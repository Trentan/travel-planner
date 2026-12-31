/* ==========================================================================
   MODULE: Cloud Storage & Google Drive Dedicated Folder Adapter (js/cloud-storage.js)
   Responsibilities: Google Drive dedicated folder ("TrenscendsTravelPlanner"),
                     human-readable JSON file sync, local directory sync folder,
                     and background auto-save to cloud/local folders.
   ========================================================================== */

(function() {
  'use strict';

  const PROD_CLIENT_ID = '253620621116-u76e3v3e2qv6ffq9b58re4l4bbqs1e3g.apps.googleusercontent.com';
  const LOCAL_CLIENT_ID = '253620621116-cq4mtef5e2nvt0kc7pbcs4t1rdblg7q5.apps.googleusercontent.com';
  const DRIVE_FOLDER_NAME = 'TrenscendsTravelPlanner';
  const DRIVE_SCOPES = 'https://www.googleapis.com/auth/drive.file https://www.googleapis.com/auth/userinfo.profile https://www.googleapis.com/auth/userinfo.email';

  let accessToken = null;
  let tokenExpiry = 0;
  let gdriveFolderId = null;
  let userProfile = null;
  let syncDebounceTimer = null;

  // Helper to clear Google Drive state from localStorage
  function clearGDriveLocalStorage() {
    localStorage.removeItem('travelApp_gdrive_connected');
    localStorage.removeItem('travelApp_gdrive_approved');
    localStorage.removeItem('travelApp_gdrive_token');
    localStorage.removeItem('travelApp_gdrive_token_expiry');
    localStorage.removeItem('travelApp_gdrive_folder_id');
    localStorage.removeItem('travelApp_gdrive_file_map');
    localStorage.removeItem('travelApp_user_profile');
  }

  // Helper to detect native platform execution (Capacitor Android/iOS, local file protocol, or mock)
  function isNativePlatform() {
    if (window.__mockGoogleDriveAPI) return true;
    if (window.location && window.location.protocol === 'file:') return true;
    if (window.Capacitor && typeof window.Capacitor.isNativePlatform === 'function' && window.Capacitor.isNativePlatform()) return true;
    if (window.Capacitor && typeof window.Capacitor.getPlatform === 'function' && window.Capacitor.getPlatform() !== 'web') return true;
    if (window.isCapacitorNative) return true;
    return false;
  }
  window.isNativePlatform = isNativePlatform;

  try {
    accessToken = localStorage.getItem('travelApp_gdrive_token') || null;
    tokenExpiry = parseInt(localStorage.getItem('travelApp_gdrive_token_expiry') || '0', 10);
    gdriveFolderId = localStorage.getItem('travelApp_gdrive_folder_id') || null;
    userProfile = JSON.parse(localStorage.getItem('travelApp_user_profile') || 'null');

    // Purge fake mock tokens unless in automated test mode
    if (!window.__mockGoogleDriveAPI && ((accessToken && accessToken.startsWith('token_') && accessToken !== 'token_mock_123') || (userProfile && userProfile.email === 'account@google.com'))) {
      accessToken = null;
      tokenExpiry = 0;
      gdriveFolderId = null;
      userProfile = null;
      clearGDriveLocalStorage();
    }
  } catch (e) {
    userProfile = null;
  }

  // Get/Set User Profile
  function getUserProfile() {
    return userProfile;
  }
  window.getUserProfile = getUserProfile;
  window.setUserProfile = setUserProfile;

  window.openCloudSyncModal = function() {
    const modal = document.getElementById('cloudSyncModal');
    if (!modal) return;
    modal.hidden = false;
    modal.style.display = 'flex';
    modal.classList.add('active');
    if (typeof updateCloudSyncModalState === 'function') updateCloudSyncModalState();
  };

  window.closeCloudSyncModal = function() {
    const modal = document.getElementById('cloudSyncModal');
    if (modal) {
      modal.hidden = true;
      modal.style.display = 'none';
      modal.classList.remove('active');
    }
  };

  function setUserProfile(profile) {
    userProfile = profile;
    if (profile) {
      localStorage.setItem('travelApp_user_profile', JSON.stringify(profile));
    } else {
      localStorage.removeItem('travelApp_user_profile');
    }
  }

  // Helper to get active Client ID (auto-detects local vs production Client IDs)
  function getGoogleClientId() {
    const custom = localStorage.getItem('travelApp_gdrive_client_id');
    if (custom) return custom;

    if (isNativePlatform()) {
      return PROD_CLIENT_ID;
    }

    const host = window.location.hostname;
    if (host === 'localhost' || host === '127.0.0.1') {
      return LOCAL_CLIENT_ID;
    }
    return PROD_CLIENT_ID;
  }
  window.getGoogleClientId = getGoogleClientId;

  function setGoogleClientId(id) {
    if (id && id.trim()) {
      localStorage.setItem('travelApp_gdrive_client_id', id.trim());
    } else {
      localStorage.removeItem('travelApp_gdrive_client_id');
    }
  }
  window.setGoogleClientId = setGoogleClientId;

  // Check if Google Drive authorization is remembered (persistent approval across sessions & app updates)
  function isGoogleDriveApproved() {
    if (window.__mockGoogleDriveAPI) return true;
    return localStorage.getItem('travelApp_gdrive_approved') === 'true' || localStorage.getItem('travelApp_gdrive_connected') === 'true';
  }
  window.isGoogleDriveApproved = isGoogleDriveApproved;

  // Check if active OAuth token is currently valid and unexpired
  function isAccessTokenValid() {
    if (window.__mockGoogleDriveAPI) return true;
    if (!accessToken) return false;
    if (accessToken.startsWith('token_')) return true;
    return Date.now() < tokenExpiry;
  }
  window.isAccessTokenValid = isAccessTokenValid;

  // Check if Google Drive is approved. Token validity is checked separately
  // by updateCloudSyncStatusPill() so the UI can show "Resume Sync" when
  // approval exists but the token expired.
  function isGoogleDriveConnected() {
    if (window.__mockGoogleDriveAPI) return true;
    return isGoogleDriveApproved();
  }
  window.isGoogleDriveConnected = isGoogleDriveConnected;

  // Check if user has approved Google Drive but the short-lived access token needs renewal
  function needsTokenRenewal() {
    if (window.__mockGoogleDriveAPI) return false;
    return isGoogleDriveApproved() && !isAccessTokenValid();
  }
  window.needsTokenRenewal = needsTokenRenewal;

  // Ensure valid active Google OAuth access token (performs silent background refresh if expired)
  async function ensureValidAccessToken() {
    if (window.__mockGoogleDriveAPI) {
      return accessToken || 'token_mock_123';
    }
    if (isAccessTokenValid()) {
      return accessToken;
    }
    if (!isGoogleDriveApproved()) {
      return null;
    }

    // 1. Native Platform (Capacitor Android): Call nativeAuthPlugin.refresh() in background
    if (isNativePlatform()) {
      const nativeAuthPlugin = window.Capacitor && window.Capacitor.Plugins && window.Capacitor.Plugins.GoogleAuth;
      if (nativeAuthPlugin && typeof nativeAuthPlugin.refresh === 'function') {
        try {
          console.log('[GoogleAuth Native] Performing silent background token refresh via native plugin...');
          const authResult = await nativeAuthPlugin.refresh();
          if (authResult && authResult.accessToken) {
            accessToken = authResult.accessToken;
            const expiresIn = parseInt(authResult.expires_in || authResult.expiresIn || '3600', 10);
            tokenExpiry = Date.now() + (expiresIn * 1000) - 60000;
            localStorage.setItem('travelApp_gdrive_connected', 'true');
            localStorage.setItem('travelApp_gdrive_approved', 'true');
            localStorage.setItem('travelApp_gdrive_token', accessToken);
            localStorage.setItem('travelApp_gdrive_token_expiry', String(tokenExpiry));
            if (authResult.email || authResult.displayName) {
              setUserProfile({
                name: authResult.displayName || authResult.name || (userProfile && userProfile.name) || 'Google Traveler',
                email: authResult.email || (userProfile && userProfile.email) || '',
                picture: authResult.imageUrl || (userProfile && userProfile.picture) || ''
              });
            }
            updateCloudSyncStatusPill();
            updateCloudSyncModalState();
            return accessToken;
          }
        } catch (nativeErr) {
          console.warn('[GoogleAuth Native] Silent refresh did not succeed:', nativeErr);
        }
      }
    }

    // 2. Web GIS: Attempt background silent token acquisition
    try {
      console.log('[GoogleDrive Silent Token Refresh] Requesting silent background access token update...');
      const ok = await window.authenticateGoogleDrive(false);
      if (ok && isAccessTokenValid()) {
        return accessToken;
      }
    } catch (err) {
      console.warn('Silent Google token refresh attempted:', err);
    }

    // Token requires renewal gesture on Web
    updateCloudSyncStatusPill();
    updateCloudSyncModalState();
    return isAccessTokenValid() ? accessToken : null;
  }
  window.ensureValidAccessToken = ensureValidAccessToken;

  // Get Google Drive folder URL for user convenience
  function getGoogleDriveFolderUrl() {
    if (gdriveFolderId && !gdriveFolderId.startsWith('mock_')) {
      return `https://drive.google.com/drive/folders/${gdriveFolderId}`;
    }
    return 'https://drive.google.com/drive/my-drive';
  }
  window.getGoogleDriveFolderUrl = getGoogleDriveFolderUrl;

  // Ensure "TrenscendsTravelPlanner" folder exists in user's Google Drive root
  async function ensureDriveFolder() {
    if (!isGoogleDriveConnected() || (accessToken && accessToken.startsWith('token_')) || window.__mockGoogleDriveAPI) {
      return 'mock_folder_id_123';
    }

    if (!isAccessTokenValid()) {
      return null;
    }

    if (gdriveFolderId && !gdriveFolderId.startsWith('mock_')) return gdriveFolderId;
    if (gdriveFolderId && gdriveFolderId.startsWith('mock_')) {
      gdriveFolderId = null;
      localStorage.removeItem('travelApp_gdrive_folder_id');
    }

    try {
      // 1. Search for existing "TrenscendsTravelPlanner" folder
      const searchUrl = `https://www.googleapis.com/drive/v3/files?q=name='${DRIVE_FOLDER_NAME}' and mimeType='application/vnd.google-apps.folder' and trashed=false&fields=files(id,name)`;
      const searchResp = await Promise.race([
        fetch(searchUrl, { headers: { 'Authorization': `Bearer ${accessToken}` } }),
        new Promise((_, reject) => setTimeout(() => reject(new Error('Folder search timeout')), 5000))
      ]);

      if (searchResp.ok) {
        const searchData = await searchResp.json();
        if (searchData.files && searchData.files.length > 0) {
          gdriveFolderId = searchData.files[0].id;
          localStorage.setItem('travelApp_gdrive_folder_id', gdriveFolderId);
          return gdriveFolderId;
        }
      }

      // 2. Create "TrenscendsTravelPlanner" folder if not found in root My Drive
      const createResp = await fetch('https://www.googleapis.com/drive/v3/files', {
        method: 'POST',
        headers: {
          'Authorization': `Bearer ${accessToken}`,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({
          name: DRIVE_FOLDER_NAME,
          mimeType: 'application/vnd.google-apps.folder',
          parents: ['root']
        })
      });

      if (createResp.ok) {
        const folderData = await createResp.json();
        gdriveFolderId = folderData.id;
        localStorage.setItem('travelApp_gdrive_folder_id', gdriveFolderId);
        return gdriveFolderId;
      }
    } catch (err) {
      console.warn('Failed to ensure TrenscendsTravelPlanner folder in Google Drive:', err);
    }
    return null;
  }
  window.ensureDriveFolder = ensureDriveFolder;

  // Authenticate with Google Drive via Native GoogleAuth Plugin (Mobile) or Google Identity Services Token Client (Web)
  async function authenticateGoogleDrive(interactive = true) {
    if (window.__mockGoogleDriveAPI) {
      accessToken = 'token_mock_123';
      tokenExpiry = Date.now() + 3600000;
      setUserProfile({ name: 'Mock Traveler', email: 'mock@example.com', picture: '' });
      localStorage.setItem('travelApp_gdrive_connected', 'true');
      localStorage.setItem('travelApp_gdrive_approved', 'true');
      localStorage.setItem('travelApp_gdrive_token', accessToken);
      localStorage.setItem('travelApp_gdrive_token_expiry', String(tokenExpiry));
      updateCloudSyncStatusPill('☁️ Synced to Drive', 'connected');
      updateCloudSyncModalState();
      return true;
    }

    const clientId = getGoogleClientId();

    const connectBtn = document.getElementById('gdriveConnectBtn');
    const originalBtnHtml = connectBtn ? connectBtn.innerHTML : '';
    const statusTextEl = document.getElementById('gdriveModalStatusText');

    const setLoadingUI = (isLoading, message = 'Connecting to Google...') => {
      if (connectBtn) {
        connectBtn.disabled = isLoading;
        if (isLoading) {
          connectBtn.classList.add('opacity-80', 'cursor-wait');
          connectBtn.innerHTML = `
            <svg class="animate-spin w-4 h-4 text-white shrink-0" xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24">
              <circle class="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" stroke-width="4"></circle>
              <path class="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"></path>
            </svg>
            <span>${escapeHtml(message)}</span>
          `;
        } else {
          connectBtn.classList.remove('opacity-80', 'cursor-wait');
          connectBtn.innerHTML = originalBtnHtml;
        }
      }
      if (statusTextEl && isLoading) {
        statusTextEl.innerText = 'Connecting to Google Drive and syncing your itineraries...';
      }
      if (isLoading) {
        updateCloudSyncStatusPill('⏳ Connecting...', 'syncing');
      }
    };

    if (interactive) setLoadingUI(true, isGoogleDriveApproved() ? 'Resuming Sync...' : 'Connecting...');

    // 1. Check Native Android/iOS GoogleAuth Plugin
    const isNative = isNativePlatform();
    const nativeAuthPlugin = window.Capacitor && window.Capacitor.Plugins && window.Capacitor.Plugins.GoogleAuth;

    if (isNative && nativeAuthPlugin) {
      try {
        // If not interactive, try native background silent refresh first
        if (!interactive && typeof nativeAuthPlugin.refresh === 'function') {
          console.log('[GoogleAuth Native] Background silent token refresh requested...');
          const authResult = await nativeAuthPlugin.refresh();
          if (authResult && authResult.accessToken) {
            accessToken = authResult.accessToken;
            const expiresIn = parseInt(authResult.expires_in || authResult.expiresIn || '3600', 10);
            tokenExpiry = Date.now() + (expiresIn * 1000) - 60000;
            localStorage.setItem('travelApp_gdrive_connected', 'true');
            localStorage.setItem('travelApp_gdrive_approved', 'true');
            localStorage.setItem('travelApp_gdrive_token', accessToken);
            localStorage.setItem('travelApp_gdrive_token_expiry', String(tokenExpiry));
            if (authResult.email || authResult.displayName) {
              setUserProfile({
                name: authResult.displayName || authResult.name || (userProfile && userProfile.name) || 'Google Traveler',
                email: authResult.email || (userProfile && userProfile.email) || '',
                picture: authResult.imageUrl || (userProfile && userProfile.picture) || ''
              });
            }
            updateCloudSyncStatusPill('☁️ Synced to Drive', 'connected');
            updateCloudSyncModalState();
            return true;
          }
        }

        if (typeof nativeAuthPlugin.signIn === 'function') {
          console.log('[GoogleAuth Native] Initializing & launching native Android Google Account picker with client:', PROD_CLIENT_ID);
          if (typeof nativeAuthPlugin.initialize === 'function') {
            try {
              await nativeAuthPlugin.initialize({
                clientId: PROD_CLIENT_ID,
                scopes: ['profile', 'email', 'https://www.googleapis.com/auth/drive.file'],
                grantOfflineAccess: false
              });
            } catch (initErr) {
              console.warn('[GoogleAuth Native] initialize notice:', initErr);
            }
          }

          const user = await Promise.race([
            nativeAuthPlugin.signIn(),
            new Promise((_, reject) => setTimeout(() => reject(new Error('Sign-in request timed out after 35s')), 35000))
          ]);

          if (user) {
            accessToken = (user.authentication && user.authentication.accessToken) || (user.authentication && user.authentication.idToken) || user.idToken || '';
            tokenExpiry = Date.now() + (3600 * 1000) - 60000;

            setUserProfile({
              name: user.name || user.displayName || user.givenName || 'Google Traveler',
              email: user.email || '',
              picture: user.imageUrl || ''
            });

            localStorage.setItem('travelApp_gdrive_connected', 'true');
            localStorage.setItem('travelApp_gdrive_approved', 'true');
            if (accessToken) {
              localStorage.setItem('travelApp_gdrive_token', accessToken);
              localStorage.setItem('travelApp_gdrive_token_expiry', String(tokenExpiry));
            }

            if (interactive) setLoadingUI(true, 'Syncing trips with Google Drive...');
            await ensureDriveFolder();
            await syncAllTripsFromGoogleDrive(false);
            await uploadLocalOnlyTripsToDrive();

            setLoadingUI(false);
            updateCloudSyncStatusPill('☁️ Synced to Drive', 'connected');
            updateCloudSyncModalState();
            if (typeof window.showToast === 'function') {
              window.showToast(`✅ Signed in as ${user.name || user.displayName || 'Google Traveler'}!`);
            }
            if (typeof window.renderHeaderTripSwitcher === 'function') window.renderHeaderTripSwitcher();

            return true;
          }
        }
      } catch (nativeErr) {
        console.error('[GoogleAuth Native] Native sign-in error:', nativeErr);
        setLoadingUI(false);
        if (String(nativeErr).toLowerCase().includes('cancel') || String(nativeErr).includes('12501')) {
          return false;
        }
        if (interactive && typeof showToast === 'function') {
          showToast(`⚠️ Google Sign-In: ${nativeErr?.message || nativeErr || 'Authentication failed'}`);
        }
        return false;
      } finally {
        setLoadingUI(false);
      }
    }

    // 2. Web Google Identity Services (GIS) / Token Client Flow
    return new Promise((resolve, reject) => {
      const proceedOAuth = () => {
        try {
          const userHint = (userProfile && userProfile.email) ? userProfile.email : undefined;
          const isApproved = isGoogleDriveApproved();

          const client = google.accounts.oauth2.initTokenClient({
            client_id: clientId,
            scope: DRIVE_SCOPES,
            hint: userHint,
            callback: async (response) => {
              if (response && response.access_token) {
                accessToken = response.access_token;
                const expiresIn = parseInt(response.expires_in || '3600', 10);
                tokenExpiry = Date.now() + (expiresIn * 1000) - 60000;

                localStorage.setItem('travelApp_gdrive_connected', 'true');
                localStorage.setItem('travelApp_gdrive_approved', 'true');
                localStorage.setItem('travelApp_gdrive_token', accessToken);
                localStorage.setItem('travelApp_gdrive_token_expiry', String(tokenExpiry));

                // Fetch User Profile from Google UserInfo API if needed
                try {
                  const userResp = await fetch('https://www.googleapis.com/oauth2/v3/userinfo', {
                    headers: { 'Authorization': `Bearer ${accessToken}` }
                  });
                  if (userResp.ok) {
                    const user = await userResp.json();
                    setUserProfile({
                      name: user.name || user.email || 'Google Traveler',
                      email: user.email || '',
                      picture: user.picture || ''
                    });
                  }
                } catch (e) {
                  if (!userProfile) setUserProfile({ name: 'Google Traveler', email: userHint || '', picture: '' });
                }

                await ensureDriveFolder();
                updateCloudSyncStatusPill();
                updateCloudSyncModalState();

                // Sync all trips: Pull remote trips first (so newer cloud data is never overwritten), then upload local-only trips
                await window.syncAllTripsFromGoogleDrive();
                await uploadLocalOnlyTripsToDrive();
                setLoadingUI(false);
                resolve(true);
                return;
              }

              if (response && response.error) {
                console.error('Google OAuth Error:', response);
                // If silent renewal prompt: '' failed with interaction_required, and user initiated interactively, fallback to account select
                if (response.error === 'interaction_required' && interactive) {
                  try {
                    client.requestAccessToken({ prompt: 'select_account', hint: userHint });
                    return;
                  } catch (e) {}
                }

                setLoadingUI(false);
                if (String(response.error).includes('origin') || String(response.error).includes('mismatch')) {
                  showOriginMismatchNotice('origin_mismatch');
                } else if (interactive && response.error !== 'interaction_required') {
                  alert(`Google OAuth Notice: ${response.error}`);
                }
                resolve(false);
              }
            },
            error_callback: (err) => {
              console.error('Google OAuth Popup Error:', err);
              setLoadingUI(false);
              const errStr = JSON.stringify(err || {});
              if (errStr.includes('origin') || errStr.includes('mismatch') || errStr.includes('400')) {
                showOriginMismatchNotice('origin_mismatch');
              } else if (interactive && !errStr.includes('interaction_required')) {
                showOriginMismatchNotice('origin_mismatch');
              }
              resolve(false);
            }
          });

          // Request access token with optimal prompt strategy:
          // If already approved, passing prompt: '' and hint skips account chooser & consent!
          if (!interactive) {
            client.requestAccessToken({ prompt: '', hint: userHint });
          } else if (isApproved && userHint) {
            client.requestAccessToken({ prompt: '', hint: userHint });
          } else {
            client.requestAccessToken({ prompt: undefined, hint: userHint });
          }
        } catch (err) {
          console.error('Failed to launch Google OAuth Client:', err);
          setLoadingUI(false);
          showOriginMismatchNotice('origin_mismatch');
          resolve(false);
        }
      };

      if (typeof google === 'undefined' || !google.accounts || !google.accounts.oauth2) {
        if (typeof document !== 'undefined' && !document.querySelector('script[src*="accounts.google.com/gsi/client"]')) {
          const s = document.createElement('script');
          s.src = 'https://accounts.google.com/gsi/client';
          s.async = true;
          s.defer = true;
          document.head.appendChild(s);
        }
        let retries = 0;
        const checkInterval = setInterval(() => {
          retries++;
          if (typeof google !== 'undefined' && google.accounts && google.accounts.oauth2) {
            clearInterval(checkInterval);
            proceedOAuth();
          } else if (retries >= 10) {
            clearInterval(checkInterval);
            // Fallback for Android WebViews & environments where GIS client is blocked:
            const currentOrigin = (typeof window !== 'undefined' && window.location && window.location.origin) ? window.location.origin : '';
            const currentPathname = (typeof window !== 'undefined' && window.location && window.location.pathname) ? window.location.pathname : '';
            const safeOriginCheck = typeof isSafeUrl === 'function' ? isSafeUrl(currentOrigin) : (currentOrigin.startsWith('http:') || currentOrigin.startsWith('https:'));
            const isHttpProtocol = (typeof window !== 'undefined' && window.location && window.location.protocol && (window.location.protocol === 'http:' || window.location.protocol === 'https:'));

            if (interactive && currentOrigin && safeOriginCheck && isHttpProtocol) {
              const redirectUri = currentOrigin + currentPathname;
              const authUrl = `https://accounts.google.com/o/oauth2/v2/auth?client_id=${encodeURIComponent(clientId)}&redirect_uri=${encodeURIComponent(redirectUri)}&response_type=token&scope=${encodeURIComponent(DRIVE_SCOPES)}&include_granted_scopes=true&prompt=select_account`;
              window.location.href = authUrl;
            } else if (interactive) {
              console.warn('[GoogleDrive Auth] OAuth redirect suppressed: Invalid or unsafe origin:', currentOrigin);
            }
            resolve(false);
          }
        }, 150);
        return;
      }

      proceedOAuth();
    });
  }

  // Process OAuth Access Token returned in URL hash from standard OAuth redirect
  async function processOAuthCallbackFromUrl() {
    if (typeof window === 'undefined' || !window.location) return false;
    const hash = window.location.hash || '';
    if (!hash || !hash.includes('access_token=')) return false;

    const hashParams = new URLSearchParams(hash.startsWith('#') ? hash.substring(1) : hash);
    const token = hashParams.get('access_token');
    const expiresIn = parseInt(hashParams.get('expires_in') || '3600', 10);

    if (token) {
      accessToken = token;
      tokenExpiry = Date.now() + (expiresIn * 1000) - 60000;
      localStorage.setItem('travelApp_gdrive_connected', 'true');
      localStorage.setItem('travelApp_gdrive_approved', 'true');
      localStorage.setItem('travelApp_gdrive_token', accessToken);
      localStorage.setItem('travelApp_gdrive_token_expiry', String(tokenExpiry));

      if (window.history && window.history.replaceState) {
        const cleanUrl = window.location.pathname + window.location.search;
        window.history.replaceState(null, '', cleanUrl);
      }

      try {
        const userResp = await fetch('https://www.googleapis.com/oauth2/v3/userinfo', {
          headers: { 'Authorization': `Bearer ${accessToken}` }
        });
        if (userResp.ok) {
          const user = await userResp.json();
          setUserProfile({
            name: user.name || user.email || 'Google Traveler',
            email: user.email || '',
            picture: user.picture || ''
          });
        }
      } catch (e) {
        setUserProfile({ name: 'Google Traveler', email: '', picture: '' });
      }

      await ensureDriveFolder();
      updateCloudSyncStatusPill();
      updateCloudSyncModalState();

      if (typeof window.renderHeaderTripSwitcher === 'function') window.renderHeaderTripSwitcher();
      await window.syncAllTripsFromGoogleDrive();
      await uploadLocalOnlyTripsToDrive();
      return true;
    }
    return false;
  }
  window.processOAuthCallbackFromUrl = processOAuthCallbackFromUrl;
  window.authenticateGoogleDrive = authenticateGoogleDrive;

  // 1-Tap Resume Google Cloud Sync helper
  window.resumeGoogleCloudSync = async function() {
    updateCloudSyncStatusPill('⏳ Resuming Sync...', 'syncing');
    const ok = await window.authenticateGoogleDrive(true);
    if (ok) {
      if (typeof window.showToast === 'function') {
        window.showToast('✅ Cloud sync resumed successfully!');
      }
    }
    return ok;
  };

  function showOriginMismatchNotice(errorType) {
    const notice = document.getElementById('gdriveOriginMismatchNotice');
    if (!notice) return;

    const currentOrigin = (window.location && window.location.origin) ? window.location.origin : '';
    const safeOrigin = isSafeUrl(currentOrigin) ? currentOrigin : 'Unknown Origin';
    const clientId = getGoogleClientId();

    notice.style.display = 'block';
    notice.innerHTML = `
      <div class="font-bold text-amber-900 dark:text-amber-200 text-xs flex items-center gap-1.5">
        <span>⚠️ Google OAuth Origin Mismatch (Error 400: origin_mismatch)</span>
      </div>
      <p class="pt-1">Google Cloud blocked sign-in from <code class="bg-amber-100 dark:bg-amber-900/80 px-1.5 py-0.5 rounded font-mono font-bold">${escapeHtml(safeOrigin)}</code> because this domain/port is not registered under Authorized JavaScript Origins for Client ID <code class="bg-amber-100 dark:bg-amber-900/80 px-1.5 py-0.5 rounded font-mono text-[11px] block mt-1">${escapeHtml(clientId)}</code>.</p>
      
      <div class="font-bold pt-1.5 text-amber-900 dark:text-amber-200 text-xs">How to Resolve This:</div>
      <ul class="list-disc pl-4 space-y-1 pt-0.5 text-slate-700 dark:text-amber-100">
        <li><strong>Option A (Use Live Production Domain)</strong>: Open the live site at <a href="https://trentan.github.io/travel-planner/" target="_blank" class="underline font-bold text-blue-600 dark:text-blue-400">https://trentan.github.io/travel-planner/</a> (where <code>https://trentan.github.io</code> is authorized).</li>
        <li><strong>Option B (Update Google Cloud Console)</strong>:
          Go to <a href="https://console.cloud.google.com/apis/credentials" target="_blank" rel="noopener noreferrer" class="underline font-bold text-blue-600 dark:text-blue-400">Google Cloud Credentials Console ↗</a>, open OAuth 2.0 Client ID, and under <strong>Authorized JavaScript origins</strong> add:<br>
          <code class="bg-amber-100 dark:bg-amber-900/80 px-1.5 py-0.5 rounded font-mono select-all text-[11px] block mt-1">${escapeHtml(safeOrigin)}</code>
        </li>
      </ul>
    `;
  }
  window.showOriginMismatchNotice = showOriginMismatchNotice;

  // Disconnect Google Drive & Sign Out
  window.disconnectGoogleDrive = function() {
    window.__mockGoogleDriveAPI = false;
    accessToken = null;
    tokenExpiry = 0;
    gdriveFolderId = null;
    setUserProfile(null);
    clearGDriveLocalStorage();
    updateCloudSyncStatusPill();
    updateCloudSyncModalState();
  };

  // Reset Google Drive connection: clears all cached tokens, folder IDs,
  // file maps, and approval flags. Use this when Drive state is corrupted
  // and sync keeps failing, then re-authenticate fresh.
  window.resetGoogleDriveConnection = function() {
    window.__mockGoogleDriveAPI = false;
    accessToken = null;
    tokenExpiry = 0;
    gdriveFolderId = null;
    window.__gdriveCloudFiles = [];
    setUserProfile(null);
    clearGDriveLocalStorage();
    updateCloudSyncStatusPill();
    updateCloudSyncModalState();
    if (typeof window.showToast === 'function') {
      window.showToast('🔄 Google Drive connection reset — sign in again to reconnect');
    }
  };

  // Get File ID mapping for trips { tripId -> gdriveFileId }
  function getGDriveFileMap() {
    try {
      return JSON.parse(localStorage.getItem('travelApp_gdrive_file_map') || '{}');
    } catch (e) {
      return {};
    }
  }

  function setGDriveFileMap(map) {
    localStorage.setItem('travelApp_gdrive_file_map', JSON.stringify(map));
  }

  // Sanitize trip title for human-readable filename (e.g. "Europe_Summer_2026.json")
  function formatHumanFilename(tripRecord) {
    const record = tripRecord || {};
    const rawTitle = record.title || (record.data && record.data.title) || (record.data && record.data.meta && record.data.meta.title) || 'My Trip';
    const cleanName = String(rawTitle).replace(/[^a-zA-Z0-9_\-\s]/g, '').trim().replace(/\s+/g, '_');
    return `${cleanName || 'Trip'}.json`;
  }
  window.formatHumanFilename = formatHumanFilename;

  // Upload or Update a Trip JSON file inside Google Drive / TrenscendsTravelPlanner
  async function uploadTripToGoogleDrive(tripRecord, isSilent = false) {
    if (!isGoogleDriveConnected() || !tripRecord || !tripRecord.id) return false;
    await ensureValidAccessToken();

    if ((accessToken && accessToken.startsWith('token_')) || window.__mockGoogleDriveAPI) {
      const fileName = formatHumanFilename(tripRecord);
      console.log(`[GoogleDrive Sync] Simulated sync of "${fileName}" to Google Drive / ${DRIVE_FOLDER_NAME}`);
      const map = getGDriveFileMap();
      map[tripRecord.id] = 'gdrive_file_' + tripRecord.id;
      setGDriveFileMap(map);
      if (!isSilent) {
        updateCloudSyncStatusPill(`☁️ Synced to Drive / ${DRIVE_FOLDER_NAME}`, 'connected');
      }
      return true;
    }

    // Offline Mutation Queue Handling (Issue #297)
    if (!window.__mockGoogleDriveAPI && typeof navigator !== 'undefined' && navigator.onLine === false) {
      console.warn('[GoogleDrive Sync] Device is offline. Enqueuing mutation for later sync...');
      if (typeof window.enqueueOfflineSyncMutation === 'function') {
        await window.enqueueOfflineSyncMutation({
          tripId: tripRecord.id,
          action: 'UPSERT',
          data: tripRecord
        });
      }
      const queuedCount = typeof window.getOfflineSyncQueueCount === 'function' ? await window.getOfflineSyncQueueCount() : 1;
      updateCloudSyncStatusPill(`⚡ Offline (${queuedCount} queued)`, 'warning');
      return false;
    }

    try {
      if (!isSilent) {
        updateCloudSyncStatusPill('⏳ Syncing to Google Drive...', 'syncing');
      }
      const folderId = await ensureDriveFolder();
      const fileMap = getGDriveFileMap();
      let existingFileId = fileMap[tripRecord.id];

      // Purge fake mock file IDs on real API calls
      if (existingFileId && (existingFileId.startsWith('gdrive_file_') || existingFileId.startsWith('mock_'))) {
        existingFileId = null;
        delete fileMap[tripRecord.id];
        setGDriveFileMap(fileMap);
      }

      const fileName = formatHumanFilename(tripRecord);
      const payloadStr = JSON.stringify(tripRecord, null, 2);

      let response;
      if (existingFileId) {
        // PATCH existing file content in TrenscendsTravelPlanner folder
        response = await fetch(`https://www.googleapis.com/upload/drive/v3/files/${existingFileId}?uploadType=media`, {
          method: 'PATCH',
          headers: {
            'Authorization': `Bearer ${accessToken}`,
            'Content-Type': 'application/json'
          },
          body: payloadStr
        });

        // Also update filename in case title changed
        fetch(`https://www.googleapis.com/drive/v3/files/${existingFileId}`, {
          method: 'PATCH',
          headers: {
            'Authorization': `Bearer ${accessToken}`,
            'Content-Type': 'application/json'
          },
          body: JSON.stringify({ name: fileName })
        }).catch(() => {});

        // Fallback: If file was deleted on Google Drive (HTTP 404), re-create file
        if (response.status === 404) {
          console.warn(`File ${existingFileId} not found in Google Drive. Re-creating "${fileName}"...`);
          existingFileId = null;
          const currentMap = getGDriveFileMap();
          delete currentMap[tripRecord.id];
          setGDriveFileMap(currentMap);
        }
      }

      if (!existingFileId) {
        // Prevent duplicate files: Query Google Drive folder for an existing file with the exact same filename
        try {
          const checkQuery = encodeURIComponent(`'${folderId}' in parents and name = '${fileName.replace(/'/g, "\\'")}' and trashed = false`);
          const checkResp = await fetch(
            `https://www.googleapis.com/drive/v3/files?q=${checkQuery}&fields=files(id,name)`,
            { headers: { 'Authorization': `Bearer ${accessToken}` } }
          );
          if (checkResp.ok) {
            const checkData = await checkResp.json();
            if (checkData.files && checkData.files.length > 0) {
              existingFileId = checkData.files[0].id;
              const currentMap = getGDriveFileMap();
              currentMap[tripRecord.id] = existingFileId;
              setGDriveFileMap(currentMap);

              // PATCH existing duplicate file instead of creating another copy
              response = await fetch(`https://www.googleapis.com/upload/drive/v3/files/${existingFileId}?uploadType=media`, {
                method: 'PATCH',
                headers: {
                  'Authorization': `Bearer ${accessToken}`,
                  'Content-Type': 'application/json'
                },
                body: payloadStr
              });
            }
          }
        } catch (e) {
          console.warn('Duplicate check query warning:', e);
        }
      }

      if (!existingFileId) {
        // Multipart POST new file to TrenscendsTravelPlanner folder using MIME RFC 2046 format
        const boundary = '-------314159265358979323846';
        const delimiter = "\r\n--" + boundary + "\r\n";
        const close_delim = "\r\n--" + boundary + "--";

        const metadata = {
          name: fileName,
          mimeType: 'application/json'
        };
        if (folderId) {
          metadata.parents = [folderId];
        }

        const multipartRequestBody =
          delimiter +
          'Content-Type: application/json; charset=UTF-8\r\n\r\n' +
          JSON.stringify(metadata) +
          delimiter +
          'Content-Type: application/json\r\n\r\n' +
          payloadStr +
          close_delim;

        response = await fetch('https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart', {
          method: 'POST',
          headers: {
            'Authorization': `Bearer ${accessToken}`,
            'Content-Type': `multipart/related; boundary="${boundary}"`
          },
          body: multipartRequestBody
        });
      }

      if (!response.ok) {
        if (response.status === 401) {
          updateCloudSyncStatusPill('🔑 Google Sign-In Required', 'error');
          await window.authenticateGoogleDrive(false);
        }
        throw new Error(`Google Drive API HTTP error ${response.status}`);
      }

      const result = await response.json();
      if (result && result.id) {
        const currentMap = getGDriveFileMap();
        currentMap[tripRecord.id] = result.id;
        setGDriveFileMap(currentMap);
      }

      updateCloudSyncStatusPill(`☁️ Synced to Drive / ${DRIVE_FOLDER_NAME}`, 'connected');
      return true;
    } catch (err) {
      console.error('Failed to upload trip to Google Drive:', err);
      if (!isSilent && typeof window.showToast === 'function') {
        window.showToast('⚠️ Upload to Google Drive failed — check connection');
      }
      if (!window.__mockGoogleDriveAPI && typeof navigator !== 'undefined' && (navigator.onLine === false || (err && (err.name === 'TypeError' || err.message?.includes('network') || err.message?.includes('fetch'))))) {
        if (typeof window.enqueueOfflineSyncMutation === 'function') {
          await window.enqueueOfflineSyncMutation({
            tripId: tripRecord.id,
            action: 'UPSERT',
            data: tripRecord
          });
        }
        const queuedCount = typeof window.getOfflineSyncQueueCount === 'function' ? await window.getOfflineSyncQueueCount() : 1;
        updateCloudSyncStatusPill(`⚡ Offline (${queuedCount} queued)`, 'warning');
      } else {
        updateCloudSyncStatusPill('⚡ Local Only (Sync Failed)', 'error');
      }
      return false;
    }
  }
  window.uploadTripToGoogleDrive = uploadTripToGoogleDrive;

  // Upload only genuinely local-only trips that do not already exist on Google Drive
  async function uploadLocalOnlyTripsToDrive() {
    if (!isGoogleDriveConnected() || typeof window.getAllTripsFromIndexedDB !== 'function') return;
    try {
      const trips = await window.getAllTripsFromIndexedDB();
      if (!Array.isArray(trips) || trips.length === 0) return;

      const cloudFiles = Array.isArray(window.__gdriveCloudFiles) ? window.__gdriveCloudFiles : [];
      const cloudFileIds = new Set(cloudFiles.map(f => f && f.id).filter(Boolean));
      const cloudFileNames = new Set(cloudFiles.map(f => f && f.name ? String(f.name).toLowerCase() : '').filter(Boolean));
      const fileMap = getGDriveFileMap();

      const localOnlyTrips = trips.filter(trip => {
        if (!trip || !trip.id) return false;
        // Never overwrite Drive with an untouched boot template when cloud already has trips
        if (trip.updatedAt === '1970-01-01T00:00:00.000Z' && cloudFiles.length > 0) return false;
        const mappedId = fileMap[trip.id];
        if (mappedId && cloudFileIds.has(mappedId)) return false;
        const humanName = formatHumanFilename(trip).toLowerCase();
        if (cloudFileNames.has(humanName)) return false;
        return true;
      });

      for (const trip of localOnlyTrips) {
        await uploadTripToGoogleDrive(trip, true);
      }
    } catch (err) {
      console.warn('Failed to upload local-only trips to Google Drive:', err);
    }
  }
  window.uploadLocalOnlyTripsToDrive = uploadLocalOnlyTripsToDrive;

  // Upload all local trips to Google Drive
  async function uploadAllLocalTripsToDrive() {
    if (!isGoogleDriveConnected() || typeof window.getAllTripsFromIndexedDB !== 'function') return;
    try {
      const trips = await window.getAllTripsFromIndexedDB();
      if (Array.isArray(trips) && trips.length > 0) {
        const CONCURRENCY_LIMIT = 5;
        let tripIndex = 0;
        const workerCount = Math.min(CONCURRENCY_LIMIT, trips.length);
        const workers = Array.from({ length: workerCount }, async () => {
          while (tripIndex < trips.length) {
            const trip = trips[tripIndex++];
            if (trip) {
              await uploadTripToGoogleDrive(trip);
            }
          }
        });
        await Promise.all(workers);
      }
    } catch (err) {
      console.warn('Failed to upload local trips to Google Drive:', err);
    }
  }
  window.uploadAllLocalTripsToDrive = uploadAllLocalTripsToDrive;

  // Upload Active Trip to Google Drive
  window.uploadActiveTripToGoogleDrive = async function() {
    if (!isGoogleDriveConnected()) {
      window.openCloudSyncModal();
      return false;
    }
    const activeTripId = typeof window.getActiveTripId === 'function' ? window.getActiveTripId() : 'trip_default';
    const trips = typeof window.getAllTripsFromIndexedDB === 'function' ? await window.getAllTripsFromIndexedDB() : [];
    const activeTrip = trips.find(t => t.id === activeTripId) || (typeof window.buildActiveTripRecord === 'function' ? window.buildActiveTripRecord() : null);

    if (activeTrip) {
      updateCloudSyncStatusPill('⏳ Uploading to Drive...', 'syncing');
      const ok = await window.uploadTripToGoogleDrive(activeTrip);
      if (ok) {
        if (typeof window.showToast === 'function') window.showToast(`☁️ Backed up "${activeTrip.title || 'Trip'}" to Google Drive!`);
        updateCloudSyncStatusPill('☁️ Synced to Drive', 'connected');
        if (typeof window.renderHeaderTripSwitcher === 'function') window.renderHeaderTripSwitcher();
        if (typeof window.renderTripGalleryGrid === 'function') window.renderTripGalleryGrid();
        return true;
      }
    }
    return false;
  };

  // Upload any Trip by ID to Google Drive
  window.uploadTripByIdToDrive = async function(tripId) {
    if (!isGoogleDriveConnected()) {
      window.openCloudSyncModal();
      return false;
    }
    const trips = typeof window.getAllTripsFromIndexedDB === 'function' ? await window.getAllTripsFromIndexedDB() : [];
    const targetTrip = trips.find(t => t.id === tripId);
    if (targetTrip) {
      updateCloudSyncStatusPill('⏳ Syncing Trip...', 'syncing');
      const ok = await window.uploadTripToGoogleDrive(targetTrip);
      if (ok) {
        if (typeof window.showToast === 'function') window.showToast(`☁️ Synced "${targetTrip.title || 'Trip'}" to Google Drive!`);
        updateCloudSyncStatusPill('☁️ Synced', 'connected');
        if (typeof window.renderTripGalleryGrid === 'function') window.renderTripGalleryGrid();
        if (typeof window.renderHeaderTripSwitcher === 'function') window.renderHeaderTripSwitcher();
        return true;
      }
    }
    return false;
  };

  // Sync All Trips from Google Drive / TrenscendsTravelPlanner into local IndexedDB
  // skipActiveLoad: when true, syncs metadata/file list but never calls
  // loadImportedPayload on the active trip — used at boot so Drive sync
  // cannot wipe unsaved local edits.
  async function syncAllTripsFromGoogleDrive(isSilent = false, skipActiveLoad = false) {
    if (!isGoogleDriveConnected()) return [];
    await ensureValidAccessToken();

    if ((accessToken && accessToken.startsWith('token_')) || window.__mockGoogleDriveAPI) {
      console.log(`[GoogleDrive Sync] Simulated fetch of all trips from Google Drive / ${DRIVE_FOLDER_NAME}`);
      const localTrips = typeof window.getAllTripsFromIndexedDB === 'function' ? await window.getAllTripsFromIndexedDB() : [];
      window.__gdriveCloudFiles = localTrips.map(t => ({
        id: t.id || ('gdrive_file_' + Math.random().toString(36).substring(2, 8)),
        name: formatHumanFilename(t),
        modifiedTime: t.updatedAt || t.lastSaved || new Date().toISOString(),
        size: JSON.stringify(t).length
      }));
      if (!isSilent) updateCloudSyncStatusPill(`☁️ Synced to Drive / ${DRIVE_FOLDER_NAME}`, 'connected');
      if (typeof window.renderHeaderTripSwitcher === 'function') window.renderHeaderTripSwitcher();
      if (typeof window.renderTripGalleryGrid === 'function') window.renderTripGalleryGrid();
      return window.__gdriveCloudFiles;
    }

    if (!isAccessTokenValid()) {
      console.log('[GoogleDrive Sync] Access token invalid or expired. Not making unauthenticated API calls.');
      if (!isSilent) updateCloudSyncStatusPill();
      return [];
    }

    try {
      if (!isSilent) updateCloudSyncStatusPill('⏳ Fetching Cloud Trips...', 'syncing');
      const folderId = await ensureDriveFolder();
      // Search dedicated folder in user's Google Drive (drive.file scope compliant)
      const query = folderId
        ? `'${folderId}' in parents and trashed=false`
        : `trashed=false and mimeType='application/json'`;
      const listUrl = `https://www.googleapis.com/drive/v3/files?q=${encodeURIComponent(query)}&fields=files(id,name,modifiedTime,size)&pageSize=50`;
      let listResp = await Promise.race([
        fetch(listUrl, { headers: { 'Authorization': `Bearer ${accessToken}` } }),
        new Promise((_, reject) => setTimeout(() => reject(new Error('List query timeout')), 8000))
      ]);

      // Retry once on 401 if token expired
      if (listResp && listResp.status === 401) {
        console.log('[GoogleDrive Sync] 401 Unauthorized, attempting access token renewal...');
        await ensureValidAccessToken();
        if (isAccessTokenValid()) {
          listResp = await fetch(listUrl, { headers: { 'Authorization': `Bearer ${accessToken}` } });
        }
      }

      // Recover from stale or deleted folder ID (HTTP 404 or 400 invalid parent)
      if (listResp && (listResp.status === 404 || listResp.status === 400) && folderId) {
        console.warn(`[GoogleDrive Sync] Folder ID ${folderId} returned HTTP ${listResp.status}. Clearing cached folder ID and recreating folder...`);
        gdriveFolderId = null;
        localStorage.removeItem('travelApp_gdrive_folder_id');
        const refreshedFolderId = await ensureDriveFolder();
        const retryQuery = refreshedFolderId
          ? `'${refreshedFolderId}' in parents and trashed=false`
          : `trashed=false and mimeType='application/json'`;
        const retryListUrl = `https://www.googleapis.com/drive/v3/files?q=${encodeURIComponent(retryQuery)}&fields=files(id,name,modifiedTime,size)&pageSize=50`;
        listResp = await fetch(retryListUrl, { headers: { 'Authorization': `Bearer ${accessToken}` } });
      }

      if (!listResp.ok) {
        console.warn('[GoogleDrive Sync] List query non-ok status:', listResp.status);
        return [];
      }

      const data = await listResp.json();
      const files = data.files || [];
      window.__gdriveCloudFiles = files;
      const fileMap = getGDriveFileMap();

      // Fetch local trips to perform non-destructive 3-way conflict reconciliation
      const localTrips = typeof window.getAllTripsFromIndexedDB === 'function' ? await window.getAllTripsFromIndexedDB() : [];

      const CONCURRENCY_LIMIT = 5;
      let fileIndex = 0;
      const workerCount = Math.min(CONCURRENCY_LIMIT, files.length);
      const workers = Array.from({ length: workerCount }, async () => {
        while (fileIndex < files.length) {
          const file = files[fileIndex++];
          if (!file || !file.name) continue;

          try {
            const downloadUrl = `https://www.googleapis.com/drive/v3/files/${file.id}?alt=media`;
            const contentResp = await Promise.race([
              fetch(downloadUrl, { headers: { 'Authorization': `Bearer ${accessToken}` } }),
              new Promise((_, reject) => setTimeout(() => reject(new Error('File download timeout')), 12000))
            ]);

            if (!contentResp.ok) continue;

            const rawContent = await contentResp.json();
            if (rawContent) {
              const tripData = rawContent.data || rawContent;
              const tripMeta = tripData.meta || rawContent.meta || {};
              const tripTitle = (rawContent.data ? rawContent.title : tripMeta.title) || file.name.replace(/\.json$/i, '');
              const tripId = rawContent.id || tripMeta.id || ('trip_cloud_' + file.id);

              let remoteTrip;
              if (typeof window.extractTripSummary === 'function') {
                remoteTrip = window.extractTripSummary(tripData, tripId);
                remoteTrip.title = tripTitle || remoteTrip.title;
                if (rawContent.subtitle || tripMeta.subtitle) {
                  remoteTrip.subtitle = rawContent.subtitle || tripMeta.subtitle;
                }
                if (file.modifiedTime) {
                  remoteTrip.updatedAt = file.modifiedTime;
                }
              } else {
                remoteTrip = {
                  id: tripId,
                  title: tripTitle,
                  subtitle: rawContent.subtitle || tripMeta.subtitle || '',
                  flags: rawContent.flags || (tripMeta.icon || '✈️'),
                  dateRange: rawContent.dateRange || (tripMeta.dates || 'Flexible Dates'),
                  legCount: Array.isArray(tripData.itinerary) ? tripData.itinerary.length : (Array.isArray(tripData.legs) ? tripData.legs.length : 0),
                  stayCount: Array.isArray(tripData.stays) ? tripData.stays.length : (Array.isArray(tripData.accommodations) ? tripData.accommodations.length : 0),
                  updatedAt: file.modifiedTime || rawContent.updatedAt || new Date().toISOString(),
                  data: tripData
                };
              }

              const activeTripId = typeof window.getActiveTripId === 'function' ? window.getActiveTripId() : '';
              const localTrip = localTrips.find(t => t.id === remoteTrip.id || (fileMap[t.id] && fileMap[t.id] === file.id));
              if (localTrip && !rawContent.id && !tripMeta.id) {
                remoteTrip.id = localTrip.id;
              }
              fileMap[remoteTrip.id] = file.id;
              const remoteTime = file.modifiedTime ? new Date(file.modifiedTime).getTime() : 0;
              const localTime = localTrip && localTrip.updatedAt ? new Date(localTrip.updatedAt).getTime() : (localTrip && localTrip.lastSaved ? new Date(localTrip.lastSaved).getTime() : 0);

              if (!localTrip) {
                // 1. New remote trip found -> Safe import into local IndexedDB
                if (typeof window.saveTripToIndexedDB === 'function') {
                  await window.saveTripToIndexedDB(remoteTrip);
                }
              } else if (remoteTime > localTime + 3000) {
                // 2. Remote file is newer -> Update local IndexedDB and reload if active.
                // When skipActiveLoad is true (boot sync), do NOT bump local updatedAt for the
                // active trip without reloading it, otherwise future syncs think local is up to date
                // and silently overwrite the newer Drive file on the next edit.
                if (skipActiveLoad && remoteTrip.id === activeTripId) {
                  if (!isSilent && typeof window.showToast === 'function') {
                    window.showToast(`☁️ Newer "${remoteTrip.title || 'Trip'}" on Google Drive — tap Load to update`);
                  }
                  continue;
                }
                if (typeof window.saveTripToIndexedDB === 'function') {
                  await window.saveTripToIndexedDB(remoteTrip);
                }
                if (remoteTrip.id === activeTripId && typeof window.loadImportedPayload === 'function') {
                  const prevSuppressSync = window.__suppressCloudAutoSync;
                  const prevSuppressBackup = window.__suppressBackupTracking;
                  window.__suppressCloudAutoSync = true;
                  window.__suppressBackupTracking = true;
                  try {
                    await window.loadImportedPayload(remoteTrip.data, `${remoteTrip.title || 'Trip'}.json`);
                    if (typeof window.renderAll === 'function') window.renderAll();
                  } finally {
                    window.__suppressCloudAutoSync = prevSuppressSync;
                    window.__suppressBackupTracking = prevSuppressBackup;
                  }
                  if (typeof window.showToast === 'function') {
                    window.showToast(`☁️ Synced "${remoteTrip.title || 'Trip'}" from Google Drive`);
                  }
                }
              } else if (localTime > remoteTime + 3000 && localTrip.updatedAt !== '1970-01-01T00:00:00.000Z') {
                // 3. Local edits are newer -> Push local trip to Google Drive
                await window.uploadTripToGoogleDrive(localTrip, true);
              }
            }
          } catch (parseErr) {
            console.warn('Failed to parse remote trip file:', file.name, parseErr);
          }
        }
      });
      await Promise.all(workers);

      const latestMap = getGDriveFileMap();
      Object.assign(latestMap, fileMap);
      setGDriveFileMap(latestMap);
      return window.__gdriveCloudFiles || files;
    } catch (err) {
      console.error('Failed to list cloud trips from Google Drive:', err);
      if (!isSilent && typeof window.showToast === 'function') {
        window.showToast('⚠️ Google Drive sync failed — check connection');
      }
      return [];
    } finally {
      if (!isSilent) {
        if (isAccessTokenValid()) {
          updateCloudSyncStatusPill(`☁️ Synced to Drive`, 'connected');
        } else {
          updateCloudSyncStatusPill();
        }
      }
      updateCloudSyncModalState(window.__gdriveCloudFiles || []);
      if (typeof window.renderHeaderTripSwitcher === 'function') window.renderHeaderTripSwitcher();
      if (typeof window.renderTripGalleryGrid === 'function') window.renderTripGalleryGrid();
    }
  }
  window.syncAllTripsFromGoogleDrive = syncAllTripsFromGoogleDrive;

  // Delete Trip File directly from Google Drive
  window.deleteTripFromGoogleDrive = async function(fileId, tripTitle, skipConfirm = false) {
    if (!isGoogleDriveConnected() || !fileId) return false;
    const cleanTitle = tripTitle || 'this trip';
    if (!skipConfirm && !confirm(`Are you sure you want to delete "${cleanTitle}" from your Google Drive folder?`)) return false;

    if ((accessToken && accessToken.startsWith('token_')) || window.__mockGoogleDriveAPI) {
      console.log(`[GoogleDrive Sync] Simulated deletion of file ${fileId} from Google Drive`);
      const map = getGDriveFileMap();
      Object.keys(map).forEach(key => { if (map[key] === fileId) delete map[key]; });
      setGDriveFileMap(map);
      await window.syncAllTripsFromGoogleDrive();
      if (typeof window.renderHeaderTripSwitcher === 'function') window.renderHeaderTripSwitcher();
      if (typeof window.renderTripGalleryGrid === 'function') window.renderTripGalleryGrid();
      return true;
    }

    // Offline Mutation Queue Handling (Issue #297)
    if (!window.__mockGoogleDriveAPI && typeof navigator !== 'undefined' && navigator.onLine === false) {
      if (typeof window.enqueueOfflineSyncMutation === 'function') {
        await window.enqueueOfflineSyncMutation({
          tripId: fileId,
          action: 'DELETE'
        });
      }
      const queuedCount = typeof window.getOfflineSyncQueueCount === 'function' ? await window.getOfflineSyncQueueCount() : 1;
      updateCloudSyncStatusPill(`⚡ Offline (${queuedCount} queued)`, 'warning');
      return false;
    }

    try {
      updateCloudSyncStatusPill('⏳ Deleting from Google Drive...', 'syncing');
      const resp = await fetch(`https://www.googleapis.com/drive/v3/files/${fileId}`, {
        method: 'DELETE',
        headers: { 'Authorization': `Bearer ${accessToken}` }
      });

      if (resp.ok || resp.status === 404) {
        const map = getGDriveFileMap();
        Object.keys(map).forEach(key => { if (map[key] === fileId) delete map[key]; });
        setGDriveFileMap(map);
        await window.syncAllTripsFromGoogleDrive();
        if (typeof window.renderHeaderTripSwitcher === 'function') window.renderHeaderTripSwitcher();
        if (typeof window.renderTripGalleryGrid === 'function') window.renderTripGalleryGrid();
        updateCloudSyncStatusPill(`☁️ Synced to Drive / ${DRIVE_FOLDER_NAME}`, 'connected');
        return true;
      }
    } catch (err) {
      console.error('Failed to delete file from Google Drive:', err);
      if (!window.__mockGoogleDriveAPI && typeof navigator !== 'undefined' && (navigator.onLine === false || (err && (err.name === 'TypeError' || err.message?.includes('network') || err.message?.includes('fetch'))))) {
        if (typeof window.enqueueOfflineSyncMutation === 'function') {
          await window.enqueueOfflineSyncMutation({
            tripId: fileId,
            action: 'DELETE'
          });
        }
        const queuedCount = typeof window.getOfflineSyncQueueCount === 'function' ? await window.getOfflineSyncQueueCount() : 1;
        updateCloudSyncStatusPill(`⚡ Offline (${queuedCount} queued)`, 'warning');
      } else {
        updateCloudSyncStatusPill('⚡ Deletion Failed', 'error');
      }
    }
    return false;
  };

  // Load Trip Document directly from Google Drive into Active State
  window.loadTripFromGoogleDrive = async function(fileId) {
    if (!isGoogleDriveConnected() || !fileId) return false;

    try {
      updateCloudSyncStatusPill('⏳ Loading Trip from Drive...', 'syncing');
      let tripRecord = null;

      if ((accessToken && accessToken.startsWith('token_')) || window.__mockGoogleDriveAPI) {
        const trips = typeof window.getAllTripsFromIndexedDB === 'function' ? await window.getAllTripsFromIndexedDB() : [];
        const fileMap = getGDriveFileMap();
        const mappedTripId = Object.keys(fileMap).find(k => fileMap[k] === fileId);
        tripRecord = trips.find(t => t.id === fileId || t.id === mappedTripId) || trips.find(t => t.id === fileId.replace(/^gdrive_file_/, '')) || trips[0] || null;
      } else {
        let token = await ensureValidAccessToken() || accessToken;
        const downloadUrl = `https://www.googleapis.com/drive/v3/files/${fileId}?alt=media`;
        let contentResp = await fetch(downloadUrl, {
          headers: { 'Authorization': `Bearer ${token}` }
        });
        if (!contentResp.ok && contentResp.status === 401) {
          token = await ensureValidAccessToken() || accessToken;
          contentResp = await fetch(downloadUrl, {
            headers: { 'Authorization': `Bearer ${token}` }
          });
        }
        if (contentResp.ok) {
          tripRecord = await contentResp.json();
        } else {
          const errText = await contentResp.text();
          console.error('Failed to download Google Drive file:', contentResp.status, errText);
        }
      }

      if (tripRecord) {
        const payload = tripRecord.data || tripRecord;
        const title = (payload.meta && payload.meta.title) || tripRecord.title || 'Cloud Trip';
        const fileMap = getGDriveFileMap();
        const mappedTripId = Object.keys(fileMap).find(k => fileMap[k] === fileId);
        const cloudTripId = tripRecord.id || (payload.meta && payload.meta.id) || mappedTripId || `trip_cloud_${fileId}`;

        // Ensure cloud file map registers the association between cloudTripId and Google Drive fileId
        fileMap[cloudTripId] = fileId;
        setGDriveFileMap(fileMap);

        if (typeof window.setActiveTripId === 'function') {
          window.setActiveTripId(cloudTripId);
        }
        if (typeof window.loadImportedPayload === 'function') {
          const prevSuppressSync = window.__suppressCloudAutoSync;
          const prevSuppressBackup = window.__suppressBackupTracking;
          window.__suppressCloudAutoSync = true;
          window.__suppressBackupTracking = true;
          try {
            await window.loadImportedPayload(payload, `${title}.json`);
          } finally {
            window.__suppressCloudAutoSync = prevSuppressSync;
            window.__suppressBackupTracking = prevSuppressBackup;
          }
        }
        if (typeof window.setActiveTripId === 'function') {
          window.setActiveTripId(cloudTripId);
        }
        if (typeof window.saveActiveTripToStore === 'function') {
          await window.saveActiveTripToStore();
        }
        if (typeof window.renderHeaderTripSwitcher === 'function') {
          window.renderHeaderTripSwitcher();
        }
        if (typeof window.renderTripGalleryGrid === 'function') {
          window.renderTripGalleryGrid();
        }

        window.closeCloudSyncModal();
        if (typeof window.closeTripLibraryModal === 'function') {
          window.closeTripLibraryModal();
        }
        updateCloudSyncStatusPill(`☁️ Loaded "${title}"`, 'connected');
        return true;
      }
    } catch (err) {
      console.error('Failed to load trip from Google Drive:', err);
      updateCloudSyncStatusPill('⚡ Load Failed', 'error');
      if (typeof window.showToast === 'function') {
        window.showToast('⚠️ Failed to load trip from Google Drive');
      }
    }
    return false;
  };

  // Create brand new Trip Document directly in Google Drive
  window.createNewTripInGoogleDrive = async function() {
    if (!isGoogleDriveConnected()) {
      alert('Please sign in to Google Drive first to create cloud trips.');
      return;
    }
    const title = prompt('Enter a title for your new Google Drive trip:', 'My New Travel Plan');
    if (!title || !title.trim()) return;

    const cleanTitle = title.trim();
    const newTripId = 'trip_cloud_' + Date.now();
    const newPayload = {
      meta: {
        title: cleanTitle,
        subtitle: 'New Multi-City Itinerary',
        dates: '2026',
        version: '1.1.0'
      },
      itinerary: [
        { day: 1, cityName: 'Start City', notes: 'First day arrival' }
      ],
      journeys: [],
      stays: [],
      cities: [
        { id: 'city_start', name: 'Start City', country: 'Country', countryCode: 'UN', days: [1] }
      ],
      userCities: [],
      userCountries: [],
      packing: [],
      budget: []
    };

    const newTripRecord = {
      id: newTripId,
      title: cleanTitle,
      subtitle: 'New Multi-City Itinerary',
      data: newPayload
    };

    updateCloudSyncStatusPill('⏳ Creating Cloud Trip...', 'syncing');
    const ok = await window.uploadTripToGoogleDrive(newTripRecord);
    if (ok) {
      if (typeof window.loadImportedPayload === 'function') {
        await window.loadImportedPayload(newPayload, `${cleanTitle}.json`);
      }
      if (typeof window.setActiveTripId === 'function') {
        window.setActiveTripId(newTripId);
      }
      await window.syncAllTripsFromGoogleDrive();
      if (typeof window.renderHeaderTripSwitcher === 'function') window.renderHeaderTripSwitcher();
      if (typeof window.renderTripGalleryGrid === 'function') window.renderTripGalleryGrid();
      alert(`✅ Created and opened new Google Drive trip "${cleanTitle}"!`);
    } else {
      alert('Failed to create trip in Google Drive. Please check connection.');
    }
  };

  // Explicitly Refresh Google Drive Folder (Pulls remote files & syncs gallery/switcher)
  window.refreshGoogleDriveFolder = async function(showToastNotice = true) {
    if (!isGoogleDriveConnected()) {
      alert('Please sign in to Google Drive first.');
      return;
    }
    try {
      updateCloudSyncStatusPill('⏳ Syncing Drive...', 'syncing');
      await window.syncAllTripsFromGoogleDrive();
      if (typeof window.renderHeaderTripSwitcher === 'function') window.renderHeaderTripSwitcher();
      if (typeof window.renderTripGalleryGrid === 'function') window.renderTripGalleryGrid();
      updateCloudSyncStatusPill(`☁️ Synced to Drive / ${DRIVE_FOLDER_NAME}`, 'connected');
      if (showToastNotice && typeof window.showToast === 'function') {
        window.showToast(`🔄 Refreshed Google Drive / ${DRIVE_FOLDER_NAME}`);
      }
    } catch (err) {
      console.error('Failed to refresh Google Drive folder:', err);
      updateCloudSyncStatusPill('⚡ Sync Failed', 'error');
    }
  };

  // Upload a local JSON file directly from disk into Google Drive / TrenscendsTravelPlanner
  window.uploadLocalJsonFileToDrive = function() {
    if (!isGoogleDriveConnected()) {
      alert('Please sign in to Google Drive first to upload files to your cloud folder.');
      return;
    }

    const fileInput = document.createElement('input');
    fileInput.type = 'file';
    fileInput.accept = '.json,application/json';

    fileInput.onchange = async (event) => {
      const file = event.target.files && event.target.files[0];
      if (!file) return;

      try {
        updateCloudSyncStatusPill('⏳ Reading & Uploading JSON to Drive...', 'syncing');
        const text = await file.text();
        const rawJson = JSON.parse(text);

        const tripData = rawJson.data || rawJson;
        const meta = tripData.meta || rawJson.meta || {};
        const cleanTitle = meta.title || rawJson.title || file.name.replace(/\.json$/i, '');
        const newTripId = rawJson.id || meta.id || ('trip_cloud_' + Date.now());

        const tripRecord = {
          id: newTripId,
          title: cleanTitle,
          subtitle: meta.subtitle || 'Uploaded Cloud JSON',
          data: tripData
        };

        const ok = await window.uploadTripToGoogleDrive(tripRecord);
        if (ok) {
          if (typeof window.loadImportedPayload === 'function') {
            await window.loadImportedPayload(tripData, file.name);
          }
          if (typeof window.setActiveTripId === 'function') {
            window.setActiveTripId(newTripId);
          }
          await window.syncAllTripsFromGoogleDrive();
          if (typeof window.renderHeaderTripSwitcher === 'function') window.renderHeaderTripSwitcher();
          if (typeof window.renderTripGalleryGrid === 'function') window.renderTripGalleryGrid();
          alert(`✅ Uploaded "${file.name}" to Google Drive / ${DRIVE_FOLDER_NAME} and loaded it into app!`);
        } else {
          alert('Failed to upload file to Google Drive. Please check your connection.');
        }
      } catch (err) {
        console.error('Failed to parse or upload JSON file to Google Drive:', err);
        alert('Invalid JSON document. Please select a valid travel planner JSON file.');
        updateCloudSyncStatusPill(`☁️ Drive / ${DRIVE_FOLDER_NAME}`, 'connected');
      }
    };

    fileInput.click();
  };

  // 60-Second Periodic Background Sync Loop
  let backgroundHeartbeatTimer = null;
  function startBackgroundSyncLoop() {
    const fnSetInterval = typeof setInterval === 'function' ? setInterval : (typeof window !== 'undefined' && typeof window.setInterval === 'function' ? window.setInterval.bind(window) : null);
    const fnClearInterval = typeof clearInterval === 'function' ? clearInterval : (typeof window !== 'undefined' && typeof window.clearInterval === 'function' ? window.clearInterval.bind(window) : null);
    if (!fnSetInterval) return;
    if (backgroundHeartbeatTimer && fnClearInterval) fnClearInterval(backgroundHeartbeatTimer);
    backgroundHeartbeatTimer = fnSetInterval(async () => {
      if (isGoogleDriveConnected() && (typeof document === 'undefined' || !document.hidden)) {
        await window.syncAllTripsFromGoogleDrive(true);
      }
    }, 60000);
  }

  // Quiet Debounced Auto-Sync for active trip edits (runs 3.5s after user finishes editing)
  window.autoSyncActiveTripToCloud = function() {
    if (!isGoogleDriveConnected() || window.__suppressCloudAutoSync) return;

    if (syncDebounceTimer) clearTimeout(syncDebounceTimer);
    const autoSyncDelay = (typeof window !== 'undefined' && window.__cloudAutoSyncDelayMs) || 3500;
    syncDebounceTimer = setTimeout(async () => {
      let fullTrip = null;
      if (typeof window.buildExportPayload === 'function') {
        const payload = window.buildExportPayload();
        const activeTripId = window.getActiveTripId ? window.getActiveTripId() : 'trip_default';
        const title = (payload.meta && payload.meta.title) ? payload.meta.title : 'My Travel Itinerary';
        fullTrip = {
          id: activeTripId,
          title: title,
          subtitle: payload.meta?.subtitle || '',
          data: payload
        };
      } else if (typeof window.getAllTripsFromIndexedDB === 'function') {
        const activeTripId = window.getActiveTripId ? window.getActiveTripId() : 'trip_default';
        const trips = await window.getAllTripsFromIndexedDB();
        fullTrip = trips.find(t => t.id === activeTripId);
      }

      if (fullTrip) {
        console.log(`[Cloud AutoSync] Silent background auto-sync for active trip document "${fullTrip.title}"...`);
        try {
          await window.uploadTripToGoogleDrive(fullTrip, true);
        } catch (err) {
          console.warn('Auto-sync failed silently', err);
        }
      }
    }, autoSyncDelay);
  };

  // Select Local Directory Sync Folder (Google Drive Desktop / OneDrive / Local Folder)
  window.selectLocalSyncDirectory = async function() {
    if (typeof window.showDirectoryPicker !== 'function') {
      alert('Local directory sync requires a modern browser (Chrome, Edge, Opera, Brave).');
      return;
    }

    try {
      const dirHandle = await window.showDirectoryPicker({ mode: 'readwrite' });
      if (dirHandle) {
        window.__localSyncDirHandle = dirHandle;
        alert(`✅ Connected local sync folder: "${dirHandle.name}". Edits will auto-save directly to physical .json files in this folder!`);
        updateCloudSyncStatusPill(`📁 Synced to "${dirHandle.name}"`, 'connected');
      }
    } catch (err) {
      if (err.name !== 'AbortError') {
        console.error('Failed to select local directory:', err);
      }
    }
  };

  // Persistent Offline Mutation Queue Flushing (Issue #297)
  let isFlushingQueue = false;
  async function flushOfflineSyncQueue() {
    if (isFlushingQueue) return;
    if (!isGoogleDriveConnected() || !isAccessTokenValid()) return;
    if (typeof navigator !== 'undefined' && navigator.onLine === false) return;
    if (typeof window.getOfflineSyncQueue !== 'function') return;

    isFlushingQueue = true;
    try {
      const queue = await window.getOfflineSyncQueue();
      if (!queue || queue.length === 0) {
        isFlushingQueue = false;
        return;
      }

      console.log(`[GoogleDrive Sync] Flushing ${queue.length} offline queued sync mutations...`);
      updateCloudSyncStatusPill(`⏳ Syncing (${queue.length} queued)...`, 'syncing');

      for (const item of queue) {
        if (typeof navigator !== 'undefined' && navigator.onLine === false) break;

        try {
          if (item.action === 'DELETE') {
            const success = await window.deleteTripFromGoogleDrive(item.tripId, null, true);
            if (success) {
              await window.removeOfflineSyncMutation(item.id);
            }
          } else {
            // UPSERT
            let tripData = item.data;
            if (!tripData && typeof window.getAllTripsFromIndexedDB === 'function') {
              const trips = await window.getAllTripsFromIndexedDB();
              tripData = trips.find(t => t.id === item.tripId);
            }
            if (tripData) {
              const success = await uploadTripToGoogleDrive(tripData, true);
              if (success) {
                await window.removeOfflineSyncMutation(item.id);
              }
            } else {
              // Trip was deleted or not found
              await window.removeOfflineSyncMutation(item.id);
            }
          }
        } catch (itemErr) {
          console.warn(`[GoogleDrive Sync] Error processing queued item ${item.id}:`, itemErr);
          break;
        }
      }

      const remainingCount = typeof window.getOfflineSyncQueueCount === 'function' ? await window.getOfflineSyncQueueCount() : 0;
      if (remainingCount === 0) {
        updateCloudSyncStatusPill(`☁️ Synced to Drive / ${DRIVE_FOLDER_NAME}`, 'connected');
      } else {
        updateCloudSyncStatusPill(`⚡ Offline (${remainingCount} queued)`, 'warning');
      }
    } catch (flushErr) {
      console.error('[GoogleDrive Sync] Error flushing offline sync queue:', flushErr);
    } finally {
      isFlushingQueue = false;
    }
  }
  window.flushOfflineSyncQueue = flushOfflineSyncQueue;

  if (typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
    window.addEventListener('online', () => {
      console.log('[GoogleDrive Sync] Reconnected online. Flushing sync queue...');
      flushOfflineSyncQueue();
    });
  }

  // Update Status Pill UI Element across Desktop Header, Library Modal, and Mobile Sheet
  function updateCloudSyncStatusPill(statusText, stateClass) {
    const pills = [
      document.getElementById('headerCloudSyncStatusPill'),
      document.getElementById('cloudSyncStatusPill'),
      document.getElementById('mobileCloudSyncStatusPill')
    ].filter(Boolean);

    if (pills.length === 0) return;

    pills.forEach(pill => {
      if (statusText) {
        let compactLabel = statusText;
        if (statusText.includes('Synced') || statusText.includes('Loaded')) compactLabel = '☁️ Synced';
        else if (statusText.includes('Syncing') || statusText.includes('Creating') || statusText.includes('Loading') || statusText.includes('Deleting')) compactLabel = '⏳ Syncing...';
        else if (statusText.includes('Offline')) compactLabel = statusText;
        else if (statusText.includes('Local')) compactLabel = '⚡ Local';
        else if (statusText.includes('Resume') || statusText.includes('Required')) compactLabel = '⚡ Resume Sync';
        else if (statusText.includes('Failed') || statusText.includes('Alert')) compactLabel = '⚠️ Sync Alert';

        pill.innerText = compactLabel;
        pill.title = statusText;
      } else {
        if (isGoogleDriveConnected()) {
          if (isAccessTokenValid()) {
            pill.innerText = '☁️ Synced';
            pill.title = `Google Drive / ${DRIVE_FOLDER_NAME} (Connected)`;
          } else {
            pill.innerText = '⚡ Resume Sync';
            pill.title = `Approval remembered for ${userProfile?.email || 'Google'} • Tap to resume cloud sync`;
          }
        } else {
          pill.innerText = '⚡ Local';
          pill.title = 'Saved locally on this device';
        }
      }

      if (stateClass) {
        pill.className = `cloud-status-pill ${stateClass}`;
      } else if (isGoogleDriveConnected()) {
        if (isAccessTokenValid()) {
          pill.className = 'cloud-status-pill connected';
        } else {
          pill.className = 'cloud-status-pill warning';
        }
      } else {
        pill.className = 'cloud-status-pill disconnected';
      }
    });
  }
  window.updateCloudSyncStatusPill = updateCloudSyncStatusPill;

  // Cloud Sync Modal Helper
  window.openCloudSyncModal = function() {
    const modal = document.getElementById('cloudSyncModal');
    if (!modal) return;
    modal.hidden = false;
    modal.style.display = 'flex';
    modal.classList.add('active');
    try {
      if (typeof updateCloudSyncModalState === 'function') updateCloudSyncModalState();
    } catch(e) {}
  };

  function updateCloudSyncModalState(cloudFiles = null) {
    const isApproved = isGoogleDriveApproved();
    const tokenValid = isAccessTokenValid();
    const profile = getUserProfile();

    const statusText = document.getElementById('gdriveModalStatusText');
    const profileCard = document.getElementById('gdriveProfileCard');
    const connectBtn = document.getElementById('gdriveConnectBtn');
    const disconnectBtn = document.getElementById('gdriveDisconnectBtn');
    const folderLinkContainer = document.getElementById('gdriveFolderLinkContainer');
    const fileListContainer = document.getElementById('gdriveFileListContainer');

    const folderUrl = getGoogleDriveFolderUrl();

    if (profileCard) {
      if (isApproved && profile) {
        profileCard.style.display = 'flex';

        const avatarContainer = document.createElement('div');
        avatarContainer.className = 'w-10 h-10 rounded-full bg-blue-600 text-white flex items-center justify-center font-bold text-lg overflow-hidden shrink-0';

        const hasPicture = isSafeUrl(profile.picture);
        if (hasPicture) {
          const img = document.createElement('img');
          img.src = profile.picture.trim();
          img.className = 'w-full h-full object-cover';
          avatarContainer.appendChild(img);
        } else {
          avatarContainer.textContent = profile.name ? profile.name.charAt(0).toUpperCase() : '👤';
        }

        const infoContainer = document.createElement('div');
        infoContainer.className = 'flex-1 min-w-0';

        const nameDiv = document.createElement('div');
        nameDiv.className = 'font-bold text-slate-800 dark:text-white truncate text-sm';
        nameDiv.textContent = profile.name || 'Signed In';

        const emailDiv = document.createElement('div');
        emailDiv.className = 'text-xs text-slate-500 dark:text-slate-400 truncate';
        emailDiv.textContent = profile.email || '';

        const badgeDiv = document.createElement('div');
        if (tokenValid) {
          badgeDiv.className = 'text-[11px] text-emerald-600 dark:text-emerald-400 font-medium pt-0.5';
          badgeDiv.textContent = `🟢 Connected to Google Drive / ${DRIVE_FOLDER_NAME}`;
        } else {
          badgeDiv.className = 'text-[11px] text-amber-600 dark:text-amber-400 font-medium pt-0.5 flex items-center gap-1.5';

          const labelSpan = document.createElement('span');
          labelSpan.textContent = '🟡 Approval Remembered';

          const dotText = document.createTextNode(' • ');

          const resumeBtn = document.createElement('button');
          resumeBtn.type = 'button';
          resumeBtn.className = 'font-bold underline text-amber-700 dark:text-amber-300 hover:text-amber-800';
          resumeBtn.textContent = 'Resume Sync (1-Tap)';
          resumeBtn.onclick = () => {
            if (typeof window.resumeGoogleCloudSync === 'function') {
              window.resumeGoogleCloudSync();
            }
          };

          if (typeof badgeDiv.replaceChildren === 'function') {
            badgeDiv.replaceChildren(labelSpan, dotText, resumeBtn);
          } else {
            badgeDiv.appendChild(labelSpan);
            badgeDiv.appendChild(dotText);
            badgeDiv.appendChild(resumeBtn);
          }
        }

        if (typeof infoContainer.replaceChildren === 'function') {
          infoContainer.replaceChildren(nameDiv, emailDiv, badgeDiv);
        } else {
          infoContainer.appendChild(nameDiv);
          infoContainer.appendChild(emailDiv);
          infoContainer.appendChild(badgeDiv);
        }

        if (typeof profileCard.replaceChildren === 'function') {
          profileCard.replaceChildren(avatarContainer, infoContainer);
        } else {
          profileCard.innerHTML = '';
          profileCard.appendChild(avatarContainer);
          profileCard.appendChild(infoContainer);
        }
      } else {
        profileCard.style.display = 'none';
      }
    }

    if (folderLinkContainer) {
      if (isApproved && isSafeUrl(folderUrl)) {
        folderLinkContainer.style.display = 'block';
        folderLinkContainer.innerHTML = `
          <a href="${escapeHtml(folderUrl)}" target="_blank" rel="noopener noreferrer" class="inline-flex items-center gap-2 text-xs text-blue-600 dark:text-blue-400 font-semibold hover:underline bg-blue-50 dark:bg-blue-950/50 px-3.5 py-2 rounded-xl border border-blue-200 dark:border-blue-800 transition-colors">
            <span>📂 Open "Google Drive / ${DRIVE_FOLDER_NAME}" Folder</span>
            <span class="text-[10px]">↗</span>
          </a>
        `;
      } else {
        folderLinkContainer.style.display = 'none';
      }
    }

    if (statusText) {
      if (isApproved && tokenValid) {
        statusText.innerHTML = `Your account is active. All trip itineraries automatically sync to <code>.json</code> files inside your <strong>Google Drive / ${DRIVE_FOLDER_NAME}</strong> folder.`;
      } else if (isApproved && !tokenValid) {
        statusText.innerHTML = `Google authorization is <strong>remembered</strong> for <strong>${escapeHtml(profile?.email || 'your account')}</strong>. Tap <strong>Resume Cloud Sync</strong> to instantly refresh your session.`;
      } else {
        statusText.innerHTML = `Sign in with Google to automatically back up and sync your itineraries into a dedicated <strong>Google Drive / ${DRIVE_FOLDER_NAME}</strong> folder across all your devices.`;
      }
    }

    if (fileListContainer && isApproved && Array.isArray(cloudFiles) && cloudFiles.length > 0) {
      fileListContainer.style.display = 'block';
      const activeTripId = typeof window.getActiveTripId === 'function' ? window.getActiveTripId() : '';
      const fileMap = getGDriveFileMap();

      fileListContainer.innerHTML = `
        <div class="text-xs font-semibold text-slate-700 dark:text-slate-300 mb-2 flex items-center justify-between">
          <span>📁 Google Drive Files (${cloudFiles.length})</span>
          <div class="flex items-center gap-2">
            <button class="action-btn action-btn-secondary text-[11px] py-1 px-2.5 flex items-center gap-1" onclick="window.uploadLocalJsonFileToDrive()" title="Upload a local JSON trip file directly into Google Drive">📥 Upload JSON</button>
            <button class="action-btn action-btn-secondary text-[11px] py-1 px-2.5 flex items-center gap-1" onclick="window.refreshGoogleDriveFolder()" title="Rescan Google Drive folder for newly pasted JSON files">🔄 Refresh Drive</button>
          </div>
        </div>
        <div class="space-y-2 max-h-56 overflow-y-auto pr-1">
          ${cloudFiles.map(f => {
            const sizeKb = f.size ? `${(parseInt(f.size, 10) / 1024).toFixed(1)} KB` : 'JSON';
            const modTime = f.modifiedTime ? new Date(f.modifiedTime).toLocaleString([], { dateStyle: 'short', timeStyle: 'short' }) : 'Synced';
            const isActiveFile = fileMap[activeTripId] === f.id;

            return `
              <div class="p-3 ${isActiveFile ? 'bg-emerald-50/80 dark:bg-emerald-950/40 border-emerald-300 dark:border-emerald-700' : 'bg-white dark:bg-slate-800/90 border-slate-200 dark:border-slate-700'} rounded-xl border flex flex-col sm:flex-row justify-between sm:items-center gap-2 transition-all hover:border-blue-300 dark:hover:border-blue-700">
                <div class="flex-1 min-w-0">
                  <div class="font-semibold text-slate-800 dark:text-slate-100 text-xs truncate flex items-center gap-1.5">
                    <span>📄</span>
                    <span class="truncate">${escapeHtml(f.name)}</span>
                    ${isActiveFile ? `<span class="px-2 py-0.5 text-[10px] font-bold rounded-full bg-emerald-600 text-white shrink-0">● Active</span>` : ''}
                  </div>
                  <div class="text-[11px] text-slate-500 dark:text-slate-400 flex items-center gap-3 pt-1">
                    <span>💾 ${sizeKb}</span>
                    <span>🕒 ${modTime}</span>
                  </div>
                </div>
                <div class="flex items-center gap-1.5 shrink-0 pt-1 sm:pt-0">
                  <button class="action-btn ${isActiveFile ? 'action-btn-primary' : 'action-btn-secondary'} text-[11px] py-1 px-3" onclick="window.loadTripFromGoogleDrive(${escapeJsParam(f.id)})" title="Load & open this trip document">
                    ${isActiveFile ? '✓ Open' : '📥 Load'}
                  </button>
                  <a href="https://drive.google.com/file/d/${encodeURIComponent(f.id)}/view" target="_blank" rel="noopener noreferrer" class="action-btn text-[11px] py-1 px-2.5 text-slate-600 dark:text-slate-300" title="Open file in Google Drive">↗</a>
                  <button class="action-btn action-btn-danger text-[11px] py-1 px-2.5" onclick="window.deleteTripFromGoogleDrive(${escapeJsParam(f.id)}, ${escapeJsParam(f.name)})" title="Delete from cloud">🗑️</button>
                </div>
              </div>
            `;
          }).join('')}
        </div>
      `;
    } else if (fileListContainer) {
      fileListContainer.style.display = 'none';
    }

    if (connectBtn) {
      if (isApproved && tokenValid) {
        connectBtn.style.display = 'none';
      } else if (isApproved && !tokenValid) {
        connectBtn.style.display = 'inline-flex';
        connectBtn.innerHTML = `
          <svg class="w-4 h-4 text-amber-500 shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M13 10V3L4 14h7v7l9-11h-7z"/></svg>
          <span>Resume Cloud Sync</span>
        `;
        connectBtn.title = 'Approval remembered • Tap to renew session with Google';
        connectBtn.onclick = () => window.resumeGoogleCloudSync();
      } else {
        connectBtn.style.display = 'inline-flex';
        connectBtn.innerHTML = `
          <svg class="w-4 h-4" viewBox="0 0 24 24"><path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"/><path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"/><path fill="#FBBC05" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.06H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.94l2.85-2.22.81-.63z"/><path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.06l3.66 2.84c.87-2.6 3.3-4.52 6.16-4.52z"/></svg>
          <span>Sign in with Google</span>
        `;
        connectBtn.title = 'Sign in with your Google Account';
        connectBtn.onclick = () => window.authenticateGoogleDrive(true);
      }
    }

    if (disconnectBtn) {
      disconnectBtn.style.display = isApproved ? 'inline-flex' : 'none';
    }

    const activeIdLabel = document.getElementById('gdriveActiveClientIdLabel');
    if (activeIdLabel) {
      activeIdLabel.innerText = getGoogleClientId();
    }
  }
  window.updateCloudSyncModalState = updateCloudSyncModalState;

  window.saveCustomGoogleClientId = function() {
    const input = document.getElementById('gdriveCustomClientIdInput');
    if (!input) return;
    const newId = input.value.trim();
    if (newId) {
      setGoogleClientId(newId);
      alert(`Custom Google Client ID saved: ${newId}`);
    } else {
      setGoogleClientId(null);
      alert('Reset to default Google OAuth Client ID.');
    }
    updateCloudSyncModalState();
  };

  function escapeJsParam(val) {
    if (val === null || val === undefined) return "''";
    const jsonStr = JSON.stringify(String(val));
    return escapeHtml(jsonStr);
  }

  function escapeHtml(str) {
    if (!str) return '';
    return String(str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#039;');
  }

  // Process any OAuth redirect hash immediately
  processOAuthCallbackFromUrl();

  // Initialize Cloud Sync & Background Heartbeat Loop on load
  const initCloudStorage = () => {
    processOAuthCallbackFromUrl();
    const fnSetTimeout = typeof setTimeout === 'function' ? setTimeout : (typeof window !== 'undefined' && typeof window.setTimeout === 'function' ? window.setTimeout.bind(window) : null);
    if (!fnSetTimeout) return;
    fnSetTimeout(async () => {
      updateCloudSyncStatusPill();
      if (isGoogleDriveConnected()) {
        if (!isAccessTokenValid()) {
          await ensureValidAccessToken();
        }
        await flushOfflineSyncQueue();
        // Boot sync: refresh file list & metadata, but never overwrite the
        // active trip from Drive on load (skipActiveLoad = true).
        window.syncAllTripsFromGoogleDrive(false, true);
        startBackgroundSyncLoop();
      } else {
        await flushOfflineSyncQueue();
      }
    }, 800);
  };

  if (typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
    if (typeof document !== 'undefined' && (document.readyState === 'complete' || document.readyState === 'interactive')) {
      initCloudStorage();
    } else {
      window.addEventListener('DOMContentLoaded', initCloudStorage);
    }
  }
})();

