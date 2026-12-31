/* ==========================================================================
   MODULE: Itinerary View & Rendering (js/itinerary.js)
   Responsibilities: Rendering itinerary views, leg cards, day timelines
   ========================================================================== */

function getCompactFoodQuestTitle(label) {
  const cleaned = String(label || '')
      .replace(/[\u{1F1E6}-\u{1F1FF}]/gu, '')
      .replace(/[\u{1F300}-\u{1F9FF}]/gu, '')
      .replace(/[\u{2600}-\u{26FF}]/gu, '')
      .replace(/[\u{2700}-\u{27BF}]/gu, '')
      .replace(/\p{Emoji}/gu, '')
      .replace(/\s*[→>-].*$/u, '')
      .replace(/[^\w\s()&,-]/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();

  return `${cleaned || 'Food'} - Food Quest`;
}

function stripCompactLeadingEmoji(text) {
  return String(text || '')
      .replace(/^\s*(?:\p{Extended_Pictographic}|\p{Emoji_Presentation}|\p{Emoji})+(?:\uFE0F)?\s*/gu, '')
      .replace(/^\s*[-–—:·•]+\s*/u, '')
      .trim();
}

function getLegHeaderLabelWithFlag(label) {
  if (!label) return '';
  const hasLeadingPin = /^\s*📍\s*/u.test(label);
  const strippedLabel = hasLeadingPin ? String(label).replace(/^\s*📍\s*/u, '').trim() : label;
  const hasEmoji = /[\u{1F300}-\u{1F9FF}\u{2600}-\u{26FF}\u{2700}-\u{27BF}\u{1F1E6}-\u{1F1FF}]/u.test(strippedLabel);
  if (!hasEmoji) {
    const cleanName = typeof cleanCityNavLabel === 'function' ? cleanCityNavLabel(strippedLabel) : strippedLabel.trim();
    const flag = typeof getCityFlag === 'function' ? getCityFlag(cleanName) : '📍';
    if (flag && flag !== '📍' && flag !== '🌐') {
      return flag + ' ' + strippedLabel;
    }
  }
  return label;
}

function escapeCompactText(text) {
  return String(text || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
}

/**
 * Calculates cumulative trip day metrics across sequential legs.
 * @param {number|string|object} legRef - Leg index (0-based), leg ID, or leg object.
 * @param {number} [dayIndex] - Day index within the leg (0-based).
 * @param {Array} [data] - Optional itinerary array (defaults to appData).
 * @returns {object}
 */
function getTripDayMetrics(legRef, dayIndex, data) {
  const itinerary = Array.isArray(data) ? data : (typeof appData !== 'undefined' && Array.isArray(appData) ? appData : []);
  let targetLegIndex = -1;

  if (typeof legRef === 'number') {
    targetLegIndex = legRef;
  } else if (typeof legRef === 'string') {
    targetLegIndex = itinerary.findIndex(l => String(l?.id) === String(legRef));
  } else if (legRef && typeof legRef === 'object') {
    targetLegIndex = itinerary.findIndex(l => l === legRef || (legRef.id && String(l?.id) === String(legRef.id)));
  }

  let totalTripDays = 0;
  let priorDays = 0;
  let targetLegDays = 0;

  itinerary.forEach((leg, idx) => {
    const daysCount = Array.isArray(leg?.days) ? leg.days.length : 0;
    if (idx < targetLegIndex) {
      priorDays += daysCount;
    } else if (idx === targetLegIndex) {
      targetLegDays = daysCount;
    }
    totalTripDays += daysCount;
  });

  const hasDays = targetLegDays > 0;
  const legStartDay = hasDays ? priorDays + 1 : priorDays;
  const legEndDay = priorDays + targetLegDays;

  let legTripDayRange = '';
  let legTripDayRangeShort = '';
  if (hasDays) {
    if (legStartDay === legEndDay) {
      legTripDayRange = `Trip Day #${legStartDay}`;
      legTripDayRangeShort = `#${legStartDay}`;
    } else {
      legTripDayRange = `Trip Days #${legStartDay}–#${legEndDay}`;
      legTripDayRangeShort = `#${legStartDay}–#${legEndDay}`;
    }
  }

  const hasDayIndex = dayIndex !== undefined && dayIndex !== null && !isNaN(Number(dayIndex));
  const numericDayIndex = hasDayIndex ? Math.max(0, Number(dayIndex)) : null;
  const isValidDay = numericDayIndex !== null && targetLegIndex >= 0 && targetLegIndex < itinerary.length && targetLegDays > 0 && numericDayIndex < targetLegDays;
  const globalDayIndex = isValidDay ? priorDays + numericDayIndex + 1 : null;
  const cityDayIndex = isValidDay ? numericDayIndex + 1 : null;

  return {
    totalTripDays,
    globalDayIndex,
    cityDayIndex,
    cityTotalDays: targetLegDays,
    legStartDay,
    legEndDay,
    legTripDayRange,
    legTripDayRangeShort
  };
}
if (typeof window !== 'undefined') {
  window.getTripDayMetrics = getTripDayMetrics;
}

function getActivityStatusBadgeHtml(status, clickHandlerCall = '') {
  if (!status || status === 'none' || status === 'null') {
    return '';
  }
  return renderStatusBadge(status, {
    onClick: clickHandlerCall,
    title: 'Change activity status'
  });
}

function getStayStatusBadgeHtml(status, clickHandlerCall = '') {
  if (!status || status === 'none' || status === 'null') {
    return '';
  }
  return renderStatusBadge(status, {
    onClick: clickHandlerCall,
    title: 'Change stay status'
  });
}

function getTransportStatusBadgeHtml(status, clickHandlerCall = '') {
  if (!status || status === 'none' || status === 'null') {
    return '';
  }
  return renderStatusBadge(status, {
    onClick: clickHandlerCall,
    title: 'Change transport status'
  });
}

function renderActivityAudioTourMeta(item) {
  const ref = String(item?.externalLink || item?.audioRef || item?.audioUrl || '').trim();
  if (!ref) return '';
  const label = /^https?:\/\//i.test(ref) ? 'Open link' : 'External ref';
  const safeLabel = escapeCompactText(label);
  const safeRef = escapeCompactText(ref);
  const refHtml = /^https?:\/\//i.test(ref)
      ? `<a href="${safeRef}" target="_blank" rel="noopener noreferrer" onclick="event.stopPropagation();" class="hover:underline">${safeLabel}</a>`
      : `${safeLabel}<span class="audio-tour-ref">${safeRef}</span>`;
  return `<span class="audio-tour-chip">Link ${refHtml}</span>`;
}

function getActivityDisplayTitle(text) {
  const split = typeof _splitActivityTitle === 'function'
    ? _splitActivityTitle(text)
    : { title: text, location: '' };
  return { ...split, title: String(split.title || '').trim() };
}

function focusCompactInlineEditable(selector) {
  const el = typeof document !== 'undefined' ? document.querySelector(selector) : null;
  if (!el) return;
  try {
    el.focus();
    if (typeof window.getSelection === 'function' && typeof document.createRange === 'function') {
      const range = document.createRange();
      range.selectNodeContents(el);
      range.collapse(false);
      const sel = window.getSelection();
      if (sel) {
        sel.removeAllRanges();
        sel.addRange(range);
      }
    }
  } catch (_) {}
}

function getJourneysGroupedByJourneyId(source) {
  const journeysSource = source || ((typeof window !== 'undefined' && Array.isArray(window.journeys))
    ? window.journeys
    : (typeof journeys !== 'undefined' && Array.isArray(journeys) ? journeys : []));
  const byJourneyId = new Map();
  if (Array.isArray(journeysSource)) {
    for (let i = 0; i < journeysSource.length; i++) {
      const seg = journeysSource[i];
      if (seg) {
        const gid = seg.journeyId || seg.id;
        if (gid) {
          let list = byJourneyId.get(gid);
          if (!list) {
            list = [];
            byJourneyId.set(gid, list);
          }
          list.push(seg);
        }
      }
    }
    byJourneyId.forEach(list => {
      list.sort((a, b) => (a.segmentOrder || 1) - (b.segmentOrder || 1));
    });
  }
  return byJourneyId;
}

function getJourneyDisplayCost(journey, journeysByJourneyId) {
  if (!journey) return '';
  const ownCost = parseFloat(journey.cost || '0');
  if (ownCost > 0) return journey.cost;

  const gid = journey.journeyId || journey.id;
  if (gid) {
    const mapToUse = journeysByJourneyId || getJourneysGroupedByJourneyId();
    const matching = mapToUse.get(gid) || [];
    for (const seg of matching) {
      const segCost = parseFloat(seg.cost || '0');
      if (segCost > 0) {
        return seg.cost;
      }
    }
  }
  return journey.cost;
}


function renderCompactEmojiLine({ emoji, text, duration = '', cost = '', done = false }) {
  const cleanText = escapeCompactText(stripCompactLeadingEmoji(text));
  const durationTrimmed = String(duration || '').trim();
  const costTrimmed = String(cost || '').trim();
  
  let suffixParts = [];
  if (durationTrimmed) suffixParts.push(escapeCompactText(durationTrimmed));
  if (costTrimmed) suffixParts.push(`<span class="compact-inline-meta-cost">${escapeCompactText(costTrimmed)}</span>`);
  
  const suffix = suffixParts.length > 0 ? ` <span class="compact-meta-suffix">[${suffixParts.join(' · ')}]</span>` : '';
  
  return `
    <span class="compact-line">
      <span class="compact-line-emoji">${emoji}</span>
      <span class="compact-line-text ${done ? 'is-done' : ''}">${cleanText}${suffix}</span>
    </span>
  `;
}

function parseCompactDateTime(dateStr, timeStr = '') {
  if (!dateStr) return null;
  const rawTime = String(timeStr || '').trim() || '00:00';
  const isoCandidate = `${dateStr}T${rawTime}:00`;
  const direct = new Date(isoCandidate);
  if (!Number.isNaN(direct.getTime())) return direct;

  const fallback = new Date(`${dateStr} 2026 ${rawTime}`);
  if (!Number.isNaN(fallback.getTime())) return fallback;
  return null;
}


function renderCompactBlock(title, linesHtml, fullWidth = false) {
  if (!linesHtml) return '';
  return `
    <div class="compact-day-block${fullWidth ? ' compact-day-block-wide' : ''}">
      ${title ? `<div class="compact-day-block-title">${title}</div>` : ''}
      <div class="compact-day-block-lines">${linesHtml}</div>
    </div>
  `;
}

function getCompactDaySlideId(legId, dayIdx) {
  return `compact-day-${String(legId)}-${dayIdx}`;
}

function renderCompactFoodQuestItem(legIndex, item, itemIdx) {
  const itemId = `compact-food-${legIndex}-${itemIdx}`;
  const done = !!item.done;
  const rawText = String(item.text || '');
  const cleanText = stripCompactLeadingEmoji(rawText);
  const text = escapeCompactText(cleanText);
  const lower = rawText.toLowerCase();
  let foodEmoji = '&#127869;&#65039;'; // default: plate

  if (/pizza/.test(lower)) foodEmoji = '&#127829;';
  else if (/burger|hamburger/.test(lower)) foodEmoji = '&#127828;';
  else if (/sushi/.test(lower)) foodEmoji = '&#127843;';
  else if (/ramen|noodle|udon|pho/.test(lower)) foodEmoji = '&#127836;';
  else if (/taco|burrito/.test(lower)) foodEmoji = '&#127790;';
  else if (/curry/.test(lower)) foodEmoji = '&#127835;';
  else if (/lobster|prawn|shrimp|crab|fish|squid|seafood|snorkel/.test(lower)) foodEmoji = '&#129424;';
  else if (/salad|vegan|vegetarian/.test(lower)) foodEmoji = '&#129367;';
  else if (/coffee|cafe|espresso/.test(lower)) foodEmoji = '&#9749;';
  else if (/beer|bar|cocktail|wine/.test(lower)) foodEmoji = '&#127863;';
  else if (/dessert|ice cream|gelato|cake|sweet/.test(lower)) foodEmoji = '&#127856;';
  else if (/thai|som tam|massaman|khao|gaeng|tom/.test(lower)) foodEmoji = '&#127834;';

  return `
    <label class="compact-food-item" for="${itemId}">
      <input
        id="${itemId}"
        type="checkbox"
        ${done ? 'checked' : ''}
        onchange="toggleFoodCompleted(event, ${legIndex}, ${itemIdx})"
      >
      <span class="compact-food-item-copy ${done ? 'is-done' : ''}">
        <span class="compact-food-item-emoji" aria-hidden="true">${foodEmoji}</span>
        <span id="compact-food-text-${legIndex}-${itemIdx}" class="compact-food-item-text ${isEditMode ? 'is-editable' : ''}" ${isEditMode ? `contenteditable="true" onblur="updateFoodText(${legIndex}, ${itemIdx}, this.innerText)"` : ''}>${text}</span>
      </span>
      ${isEditMode ? `<span class="compact-inline-actions"><button type="button" class="compact-inline-icon-btn compact-inline-icon-btn-edit" title="Edit Food" onclick="event.preventDefault(); event.stopPropagation(); focusCompactInlineEditable('#compact-food-text-${legIndex}-${itemIdx}');">&#9998;</button><button type="button" class="compact-inline-icon-btn compact-inline-icon-btn-remove" title="Delete Food" onclick="event.preventDefault(); event.stopPropagation(); if (confirm('Delete this food quest item?')) deleteFood(${legIndex}, ${itemIdx});">&#10005;</button></span>` : ''}
    </label>
  `;
}

function getActivityItemEmoji(item, legIndex = null, dayIdx = null, fallback = '📌', matchedActivity = null) {
  if (!item) return fallback;
  if (item.category === 'audioTour' || /audio|podcast|self-guided|self guided/i.test(item.text || '') || item.audioTitle) {
    return '🎧';
  }
  if (item.category === 'food' || /food/i.test(item.text || '')) {
    return '🍽️';
  }
  if (item.category) {
    const emojis = { fitness: '🏃', sight: '🏛️', attraction: '🎢', wellness: '🧘', food: '🍽️', tour: '🚌', event: '🗓️', audioTour: '🎧' };
    return emojis[item.category] || fallback;
  }
  const matched = matchedActivity || (legIndex !== null && dayIdx !== null && typeof findAssignedSuggestedActivity === 'function' ? findAssignedSuggestedActivity(legIndex, dayIdx, item.text, item.activityId) : null);
  if (matched && matched.category) {
    const emojis = { fitness: '🏃', sight: '🏛️', attraction: '🎢', wellness: '🧘', food: '🍽️', tour: '🚌', event: '🗓️', audioTour: '🎧' };
    return emojis[matched.category] || fallback;
  }
  return fallback;
}

function getCompactActivityCategoryEmoji(cat) {
  const emojis = { fitness: '🏃', sight: '🏛️', attraction: '🎢', wellness: '🧘', food: '🍽️', tour: '🚌', event: '🗓️', audioTour: '🎧' };
  return emojis[cat] || '📌';
}


function renderCompactSuggestedActivityItem(legIndex, activityIdx, activity) {
  const isAssigned = activity.assignedDayIdx !== null && activity.assignedDayIdx !== undefined;

  let isCompleted = false;
  if (isAssigned && appData[legIndex]?.days?.[activity.assignedDayIdx]) {
    const day = appData[legIndex].days[activity.assignedDayIdx];
    const matchTexts = typeof getSuggestedActivityMatchTexts === 'function'
      ? getSuggestedActivityMatchTexts(activity)
      : [activity.title];
    const matchedItem = day.activityItems?.find(item =>
      matchTexts.includes(String(item.text || '').trim())
    );
    if (matchedItem && matchedItem.done) isCompleted = true;
  }

  const categoryEmoji = getCompactActivityCategoryEmoji(activity.category);
  const leadIcon = isAssigned ? '&#10003;' : '&#128204;';
  const titleClass = isCompleted ? 'compact-suggested-activity-title is-done' : 'compact-suggested-activity-title';
  const metaParts = [];
  if (activity.estTime) metaParts.push(`&#9201; ${escapeCompactText(activity.estTime)}`);
  if (activity.estCost) metaParts.push(`$${escapeCompactText(activity.estCost)}`);
  const metaLine = metaParts.length > 0
    ? `<div class="compact-suggested-activity-subline">${metaParts.join(' · ')}</div>`
    : '';

  const actionIcon = isAssigned ? '&#8250;' : '&#128204;';
  const actionTitle = isAssigned ? 'Move to another day' : 'Assign to day';
  const dragClass = isAssigned ? 'assigned-sight' : 'draggable-sight';
  const dragAttrs = !isAssigned ? ` draggable="true" ondragstart="handleDragStart(event, ${legIndex}, 'activity', ${activityIdx})"` : '';

  return `
    <div class="compact-suggested-activity-item ${dragClass}"${dragAttrs}>
      <span class="compact-suggested-activity-lead" aria-hidden="true">${leadIcon}</span>
      <span class="compact-suggested-activity-emoji" aria-hidden="true">${categoryEmoji}</span>
      <div class="compact-suggested-activity-main">
        <div class="${titleClass}">${escapeCompactText(activity.title)}</div>
        ${metaLine}
      </div>
      <button
        type="button"
        class="compact-activity-action-btn"
        onclick="event.stopPropagation(); openActivityAssignModal(${legIndex}, ${activityIdx})"
        title="${actionTitle}"
        aria-label="${actionTitle}"
      >
        <span class="compact-activity-action-icon">${actionIcon}</span>
      </button>
    </div>
  `;
}

function renderCompactActivitiesCard(leg, legIndex) {
  const suggestedActivities = Array.isArray(leg.suggestedActivities) ? leg.suggestedActivities : [];
  const assignedCount = suggestedActivities.filter(activity => activity && activity.assignedDayIdx !== null && activity.assignedDayIdx !== undefined).length;
  const countLabel = `${assignedCount}/${suggestedActivities.length}`;

  const activityLines = suggestedActivities.length > 0
      ? suggestedActivities.map((activity, activityIdx) => renderCompactSuggestedActivityItem(legIndex, activityIdx, activity)).join('')
      : '<div class="compact-day-empty">No suggested activities.</div>';

  return `
    <article class="compact-activities-card bg-white dark:bg-slate-800 rounded-[20px] p-4 shadow-sm border border-slate-200/80 dark:border-slate-700/80" style="border-left: 4px solid ${escapeCompactText(leg.colour || '#24485d')};">
      <div class="compact-activities-summary" style="cursor: default; user-select: none;">
        <span class="compact-activities-summary-title"><span class="compact-activities-summary-icon" aria-hidden="true">&#128204;</span> Suggested Activities</span>
        <span class="compact-activities-summary-count">${escapeCompactText(countLabel)}</span>
      </div>
      <div class="mobile-surface-card-details expanded">
        <div class="compact-suggested-activity-list">${activityLines}</div>
        ${isEditMode ? `<button class="add-btn mt-2" onclick="event.stopPropagation(); addActivity(${legIndex})">+ Add Activity</button>` : ''}
      </div>
    </article>
  `;
}

function renderCompactFoodQuestCard(leg, legIndex) {
  const foodItems = Array.isArray(leg.cityFood) ? leg.cityFood : [];
  const completedCount = foodItems.filter(item => item && item.done).length;
  const totalCount = foodItems.length;
  const countLabel = `${completedCount}/${totalCount}`;
  const progressWidth = totalCount > 0 ? Math.round((completedCount / totalCount) * 100) : 0;
  const foodLines = foodItems.length > 0
      ? foodItems.map((item, itemIdx) => renderCompactFoodQuestItem(legIndex, item, itemIdx)).join('')
      : '<div class="compact-day-empty">No food quests saved for this leg yet.</div>';

  return `
    <article class="compact-food-quest-card bg-white dark:bg-slate-800 rounded-[20px] p-4 shadow-sm border border-slate-200/80 dark:border-slate-700/80" style="border-left: 4px solid ${escapeCompactText(leg.colour || '#24485d')};">
      <div class="compact-food-summary" style="cursor: default; user-select: none;">
        <span class="compact-food-summary-title"><span class="compact-food-summary-icon" aria-hidden="true">🍔</span> Food quests</span>
        <span class="compact-food-summary-meter" aria-hidden="true"><span style="width:${progressWidth}%"></span></span>
        <span class="compact-food-summary-count">${escapeCompactText(countLabel)}</span>
      </div>
      <div class="mobile-surface-card-details expanded">
        <div class="compact-food-list">${foodLines}</div>
        ${isEditMode ? `<button class="add-btn mt-2" onclick="event.stopPropagation(); addFood(${legIndex})">+ Add Food</button>` : ''}
      </div>
    </article>
  `;
}

function renderCompactTipItem(tip, legIndex = null, tipIdx = null) {
  const rawText = typeof tip === 'string' ? tip : (tip && tip.text) || '';
  const text = escapeCompactText(rawText);
  const actions = isEditMode && legIndex !== null && tipIdx !== null
    ? `<span class="compact-inline-actions"><button type="button" class="compact-inline-icon-btn compact-inline-icon-btn-edit" title="Edit Tip" onclick="event.preventDefault(); event.stopPropagation(); focusCompactInlineEditable('#compact-tip-text-${legIndex}-${tipIdx}');">&#9998;</button><button type="button" class="compact-inline-icon-btn compact-inline-icon-btn-remove" title="Delete Tip" onclick="event.preventDefault(); event.stopPropagation(); if (confirm('Delete this tip?')) deleteLegTip(${legIndex}, ${tipIdx});">&#10005;</button></span>`
    : '';
  const tipBody = isEditMode && legIndex !== null && tipIdx !== null
    ? `
    <span class="compact-line">
      <span class="compact-line-emoji">&#128161;</span>
      <span id="compact-tip-text-${legIndex}-${tipIdx}" class="compact-line-text is-editable" contenteditable="true" onblur="updateLegTip(${legIndex}, ${tipIdx}, this.innerText)">${text || 'Untitled tip'}</span>
    </span>`
    : renderCompactEmojiLine({
      emoji: '&#128161;',
      text: rawText || 'Untitled tip'
    });
  return `
    <li class="compact-tip-item">
      ${tipBody}
      ${actions}
    </li>
  `;
}

function renderCompactTipsCard(leg, legIndex) {
  const tips = Array.isArray(leg.legTips) ? leg.legTips : [];
  const tipsList = tips.length > 0
      ? `<ul class="compact-tips-list">${tips.map((tip, tipIdx) => renderCompactTipItem(tip, legIndex, tipIdx)).join('')}</ul>`
      : '<div class="compact-day-empty">No tips saved for this leg yet.</div>';
  const countLabel = `${tips.length} tip${tips.length === 1 ? '' : 's'}`;

  return `
    <article class="compact-tips-card bg-white dark:bg-slate-800 rounded-[20px] p-4 shadow-sm border border-slate-200/80 dark:border-slate-700/80" style="border-left: 4px solid ${escapeCompactText(leg.colour || '#24485d')};">
      <div class="compact-tips-summary" style="cursor: default; user-select: none;">
        <span class="compact-tips-summary-title"><span class="compact-tips-summary-icon" aria-hidden="true">&#128161;</span> Tips</span>
        <span class="compact-tips-summary-count">${escapeCompactText(countLabel)}</span>
      </div>
      <div class="mobile-surface-card-details expanded">
        ${tipsList}
        ${isEditMode ? `<button class="add-btn mt-2" onclick="event.stopPropagation(); addLegTip(${legIndex})">+ Add Tip</button>` : ''}
      </div>
    </article>
  `;
}

function renderCompactDayNotes(leg, legIndex, day, dayIdx) {
  const notes = typeof day.notes === 'string' ? day.notes.trim() : (Array.isArray(day.notes) ? day.notes.join('\n').trim() : '');
  const hasNotes = notes.length > 0;

  if (!hasNotes) {
    return '';
  }

  const noteId = `day-note-text-${legIndex}-${dayIdx}`;

  const actions = isEditMode
    ? `<span class="compact-inline-actions inline-flex items-center gap-1 ml-auto">
        <button type="button" class="compact-inline-icon-btn compact-inline-icon-btn-edit text-xs p-1 hover:text-amber-900 dark:hover:text-amber-100" title="Edit Note" onclick="event.preventDefault(); event.stopPropagation(); focusCompactInlineEditable('#${noteId}');">&#9998;</button>
        <button type="button" class="compact-inline-icon-btn compact-inline-icon-btn-remove text-xs p-1 hover:text-red-600 dark:hover:text-red-400" title="Delete Note" onclick="event.preventDefault(); event.stopPropagation(); if (confirm('Delete this day note?')) deleteDayNote(${legIndex}, ${dayIdx});">&#10005;</button>
      </span>`
    : '';

  const body = isEditMode
    ? `<div id="${noteId}" class="compact-day-note-text is-editable text-xs text-amber-900 dark:text-amber-200 mt-1 whitespace-pre-wrap outline-none focus:ring-1 focus:ring-amber-400 rounded px-1 py-0.5" contenteditable="true" onblur="updateDayNote(${legIndex}, ${dayIdx}, this.innerText)">${escapeCompactText(notes)}</div>`
    : `<div class="compact-day-note-text text-xs text-amber-900 dark:text-amber-200 mt-1 whitespace-pre-wrap">${escapeCompactText(notes)}</div>`;

  return `
    <div class="compact-day-notes-card mb-2.5 p-2.5 bg-amber-50/80 dark:bg-amber-950/30 border border-amber-200/90 dark:border-amber-800/60 rounded-xl shadow-2xs split-item-selectable" onclick="handleSplitItemClick(this, event);" data-item-title="Day Note" data-item-type="note" data-item-notes="${escapeCompactText(notes)}">
      <div class="flex items-center gap-1.5 text-xs font-semibold text-amber-800 dark:text-amber-300">
        <span class="text-sm">📌</span>
        <span>Day Note / Tip</span>
        ${actions}
      </div>
      ${body}
    </div>
  `;
}


function renderCompactMobileLegInfoCluster(leg, legIndex) {
  const tips = Array.isArray(leg.legTips) ? leg.legTips : [];
  const foodItems = Array.isArray(leg.cityFood) ? leg.cityFood : [];
  const suggestedActivities = Array.isArray(leg.suggestedActivities) ? leg.suggestedActivities : [];
  const completedFoodCount = foodItems.filter(item => item && item.done).length;
  const legId = leg.id || String(legIndex);
  const tipsExpanded = isTipsCardExpanded(legId);
  const foodExpanded = isFoodQuestExpanded(legId);
  const activitiesExpanded = isActivitiesCardExpanded(legId);
  const tipsLabel = `${tips.length} tip${tips.length === 1 ? '' : 's'}`;
  const foodLabel = `${completedFoodCount}/${foodItems.length}`;
  const foodProgressWidth = foodItems.length > 0 ? Math.round((completedFoodCount / foodItems.length) * 100) : 0;

  const unassignedActivities = suggestedActivities
    .map((activity, activityIdx) => ({ activity, activityIdx }))
    .filter(({ activity }) => activity && (activity.assignedDayIdx === null || activity.assignedDayIdx === undefined));
  const activitiesLabel = unassignedActivities.length === 1
    ? '1 unscheduled activity'
    : `${unassignedActivities.length} unscheduled activities`;
  const accentColor = escapeCompactText(leg.colour || '#24485d');

  const tipsList = tips.length > 0
      ? `<ul class="compact-mobile-info-list">${tips.map((tip, tipIdx) => renderCompactTipItem(tip, legIndex, tipIdx)).join('')}</ul>`
      : '<div class="compact-day-empty">No tips saved for this leg yet.</div>';
  const foodLines = foodItems.length > 0
      ? foodItems.map((item, itemIdx) => renderCompactFoodQuestItem(legIndex, item, itemIdx)).join('')
      : '<div class="compact-day-empty">No food quests saved for this leg yet.</div>';
  const activityLines = unassignedActivities.length > 0
      ? unassignedActivities.map(({ activity, activityIdx }) => renderCompactSuggestedActivityItem(legIndex, activityIdx, activity)).join('')
      : '<div class="compact-day-empty">No unscheduled activities.</div>';

  return `
    <div class="compact-mobile-leg-info">
      <div class="compact-mobile-info-chips" aria-label="Leg info">
        <button
          type="button"
          class="compact-mobile-info-chip ${tipsExpanded ? 'is-active' : ''}"
          style="border-left-color:${accentColor};"
          onclick="toggleTipsCardDetails(event, '${legId}')"
          aria-expanded="${tipsExpanded ? 'true' : 'false'}"
          aria-label="Tips ${tips.length}"
          title="Tips"
        >
          <span class="compact-mobile-info-chip-title"><span aria-hidden="true">&#128161;</span> Tips</span>
          <span class="compact-mobile-info-chip-count">${tips.length}</span>
        </button>
        <button
          type="button"
          class="compact-mobile-info-chip ${foodExpanded ? 'is-active' : ''}"
          style="border-left-color:${accentColor};"
          onclick="toggleFoodQuestDetails(event, '${legId}')"
          aria-expanded="${foodExpanded ? 'true' : 'false'}"
          aria-label="Food quests ${escapeCompactText(foodLabel)} complete"
          title="Food quests"
        >
          <span class="compact-mobile-info-chip-title"><span aria-hidden="true">&#127831;</span> Food</span>
          <span class="compact-mobile-info-chip-count">${escapeCompactText(foodLabel)}</span>
          <span class="compact-mobile-info-progress" aria-hidden="true"><span style="width:${foodProgressWidth}%"></span></span>
        </button>
        <button
          type="button"
          class="compact-mobile-info-chip ${activitiesExpanded ? 'is-active' : ''}"
          style="border-left-color:${accentColor};"
          onclick="toggleActivitiesCardDetails(event, '${legId}')"
          aria-expanded="${activitiesExpanded ? 'true' : 'false'}"
          aria-label="Activities, ${escapeCompactText(activitiesLabel)}"
          title="Activities"
        >
          <span class="compact-mobile-info-chip-title"><span aria-hidden="true">&#127919;</span> Activities</span>
          <span class="compact-mobile-info-chip-count">${unassignedActivities.length}</span>
        </button>
      </div>
      ${tipsExpanded ? `
        <div class="compact-mobile-info-panel compact-mobile-info-panel-tips" style="border-left-color:${accentColor};">
          ${tipsList}
          ${isEditMode ? `<button type="button" class="mobile-panel-add-btn" onclick="event.stopPropagation(); addLegTip(${legIndex})">+ Add Tip</button>` : ''}
        </div>
      ` : ''}
      ${foodExpanded ? `
        <div class="compact-mobile-info-panel compact-mobile-info-panel-food" style="border-left-color:${accentColor};">
          <div class="compact-food-list">${foodLines}</div>
          ${isEditMode ? `<button type="button" class="mobile-panel-add-btn" onclick="event.stopPropagation(); addFood(${legIndex})">+ Add Food</button>` : ''}
        </div>
      ` : ''}
      ${activitiesExpanded ? `
        <div class="compact-mobile-info-panel compact-mobile-info-panel-activities" style="border-left-color:${accentColor};">
          <div class="compact-suggested-activity-list">${activityLines}</div>
          ${isEditMode ? `<button type="button" class="mobile-panel-add-btn" onclick="event.stopPropagation(); addActivity(${legIndex})">+ Add Activity</button>` : ''}
        </div>
      ` : ''}
    </div>
  `;
}

function formatJourneySubLocationText(segments) {
  if (!Array.isArray(segments) || segments.length === 0) return '';
  const isMultiLeg = segments.length > 1;
  return segments
    .flatMap((seg, index) => {
      const legPrefix = isMultiLeg ? `Leg ${index + 1} ` : '';
      
      let fromVal = seg.fromAddress || '';
      if (fromVal && seg.fromLocation) {
        const cleanCity = String(seg.fromLocation).trim();
        if (cleanCity && !fromVal.toLowerCase().includes(cleanCity.toLowerCase())) {
          fromVal = `${fromVal} (${cleanCity})`;
        }
      }
      
      let toVal = seg.toAddress || '';
      if (toVal && seg.toLocation) {
        const cleanCity = String(seg.toLocation).trim();
        if (cleanCity && !toVal.toLowerCase().includes(cleanCity.toLowerCase())) {
          toVal = `${toVal} (${cleanCity})`;
        }
      }

      return [
        seg.fromAddress ? `${legPrefix}Depart: ${fromVal}` : '',
        seg.toAddress ? `${legPrefix}Arrive: ${toVal}` : ''
      ];
    })
    .filter(Boolean)
    .join(' | ');
}

function renderJourneySubLocationTextHtml(text) {
  const parts = String(text || '').split(' | ').map(part => part.trim()).filter(Boolean);
  if (parts.length === 0) return '';

  return `
    <div class="transport-sub-location-details daily-timeline-sub-location-details">
      ${parts.map(part => {
        const colonIndex = part.indexOf(':');
        const label = colonIndex >= 0 ? part.slice(0, colonIndex).trim() : '';
        const value = colonIndex >= 0 ? part.slice(colonIndex + 1).trim() : part;
        return `
          <span class="transport-sub-location-detail">
            ${label ? `<span class="transport-sub-location-label">${escapeCompactText(label)}</span>` : ''}
            <span class="transport-sub-location-value">
              <a href="${getMapSearchUrl(value)}" target="_blank" rel="noopener noreferrer" class="transport-sub-location-value-link" onclick="event.stopPropagation();" title="Open in Google Maps">
                <span class="location-map-icon">&#x1F5FA;&#xFE0F;</span> ${escapeCompactText(value)}
              </a>
            </span>
          </span>
        `;
      }).join('')}
    </div>
  `;
}

function getCustomDayTitle(day, targetCity = '') {
  if (!day || !day.title) return '';
  const title = String(day.title).trim();
  if (!title) return '';
  if (/^day\s*\d+$/i.test(title)) return '';
  const city = String(targetCity || day.to || day.from || '').trim();
  if (city && title.toLowerCase() === city.toLowerCase()) return '';
  if (typeof cleanCityNavLabel === 'function') {
    const cleanT = cleanCityNavLabel(title);
    const cleanC = cleanCityNavLabel(city);
    if (cleanT && cleanC && cleanT.toLowerCase() === cleanC.toLowerCase()) return '';
  }
  return title;
}

function renderCompactDaySlide(opts = {}) {
  let leg, legIndex, day, dayIdx, totalDays, journeysByJourneyIdMap;
  if (opts && typeof opts === 'object' && ('leg' in opts || 'day' in opts)) {
    ({ leg, legIndex, day, dayIdx, totalDays, journeysByJourneyIdMap } = opts);
  } else {
    [leg, legIndex, day, dayIdx, totalDays, journeysByJourneyIdMap] = arguments;
  }
  const journeysByJourneyId = journeysByJourneyIdMap || getJourneysGroupedByJourneyId();
  const useGroupedView = typeof window !== 'undefined' && window.itineraryDayViewMode === 'grouped';
  const dayDateLabel = typeof formatTripDateForDisplay === 'function' ? formatTripDateForDisplay(day.date) : day.date;
  const dayJourneys = getDayJourneys(day.date, day.from, day.to, leg.id);
  const dayStayInfo = getStayDisplayForDay(day.date, day.to);
  const stayingHeadingNote = renderStayingHeadingNote(day.date, day.to, 'day-stay-heading-note-compact');
  const dayTotal = getDayTotal(day);
  let fromCity = String(day.from || '').trim();
  let toCity = String(day.to || '').trim();
  const hasTravelJourney = Array.isArray(dayJourneys) && dayJourneys.some(j => {
    const from = String(j?.fromLocation || '').trim().toLowerCase();
    const to = String(j?.toLocation || '').trim().toLowerCase();
    return from && to && from !== to;
  });
  if (leg.type === 'return' && fromCity.toLowerCase() === toCity.toLowerCase()) {
    const homeCity = (typeof titleData !== 'undefined' && titleData && titleData.homeCity) ? String(titleData.homeCity).trim() : 'Home';
    toCity = homeCity;
  }
  if (hasTravelJourney && fromCity.toLowerCase() === toCity.toLowerCase() && Array.isArray(dayJourneys) && dayJourneys.length > 0) {
    const journeyTo = dayJourneys.find(j => j?.toLocation && String(j.toLocation).trim().toLowerCase() !== fromCity.toLowerCase())?.toLocation;
    if (journeyTo) toCity = String(journeyTo).trim();
  }
  const isTravelDay = fromCity && toCity && fromCity.toLowerCase() !== toCity.toLowerCase();
  const cityCore = toCity || fromCity || '';
  const typePriority = { flight: 5, plane: 5, train: 4, rail: 4, bus: 3, ferry: 2, boat: 2, car: 1 };
  const inferJourneyType = journey => {
    const type = String(journey?.transportType || '').toLowerCase();
    if (type) return type;
    const blob = [journey?.provider, journey?.journeyName, journey?.notes, journey?.fromLocation, journey?.toLocation]
      .filter(Boolean)
      .join(' ')
      .toLowerCase();
    if (/(flight|air|airline|airport|terminal|depart|arrive|eva|qantas|jetstar|emirates|lufthansa|scoot|thai airways)/.test(blob)) return 'flight';
    if (/(train|rail|metro|bahn|trenitalia|renfe|jr\b|tgv|intercity)/.test(blob)) return 'train';
    if (/(bus|coach|shuttle)/.test(blob)) return 'bus';
    if (/(ferry|boat|catamaran|ship)/.test(blob)) return 'ferry';
    return 'car';
  };
  const pickBestIcon = (journeys = []) => {
    if (!Array.isArray(journeys) || journeys.length === 0) return '';
    let bestType = inferJourneyType(journeys[0]);
    let bestScore = typePriority[bestType] || 0;
    journeys.forEach(journey => {
      const t = inferJourneyType(journey);
      const score = typePriority[t] || 0;
      if (score > bestScore) {
        bestType = t;
        bestScore = score;
      }
    });
    return typeof getTransportIcon === 'function' ? getTransportIcon(bestType) : '✈️';
  };
  const normalizeCityText = value => String(value || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
  const cityMatches = (location, city) => {
    const loc = normalizeCityText(location);
    const c = normalizeCityText(city);
    if (!loc || !c) return false;
    return loc === c || loc.includes(c) || c.includes(loc);
  };
  const dayIso = normalizeDate(day.date);
  const inboundJourneys = [];
  const outboundJourneys = [];
  journeysByJourneyId.forEach(segments => {
    const first = segments[0];
    const last = segments[segments.length - 1];
    if (leg.id && first?.legId && first.legId !== leg.id) return;
    const depDate = normalizeDate(first?.departureDate || first?.dayDate || '');
    const arrDate = normalizeDate(last?.arrivalDate || last?.departureDate || last?.dayDate || '');
    const depCity = String(first?.fromLocation || '').trim();
    const arrCity = String(last?.toLocation || '').trim();

    if (cityCore && arrDate === dayIso && cityMatches(arrCity, cityCore) && depCity && !cityMatches(depCity, cityCore)) {
      inboundJourneys.push(last);
    }
    if (cityCore && depDate === dayIso && cityMatches(depCity, cityCore) && arrCity && !cityMatches(arrCity, cityCore)) {
      outboundJourneys.push(first);
    }
  });

  const inboundIcon = pickBestIcon(inboundJourneys);
  const outboundIcon = pickBestIcon(outboundJourneys);
  const travelIcon = pickBestIcon(dayJourneys || []);
  let routeLabel = (isTravelDay || hasTravelJourney)
    ? `${fromCity}${travelIcon ? ` ${travelIcon}` : ''} -> ${toCity}`
    : `${inboundIcon ? `${inboundIcon} ` : ''}${cityCore}${outboundIcon ? ` ${outboundIcon}` : ''}`;
  const customDayTitle = getCustomDayTitle(day, cityCore || toCity);
  if (customDayTitle) {
    if (customDayTitle.toLowerCase().includes(String(cityCore || toCity || '').toLowerCase())) {
      routeLabel = customDayTitle;
    } else {
      routeLabel = `${routeLabel} • ${customDayTitle}`;
    }
  } else if (day.title && !/^day\s*\d+$/i.test(String(day.title).trim())) {
    routeLabel = day.title;
  }
  const activeCityContext = String((typeof cleanCityNavLabel === 'function' ? cleanCityNavLabel(leg.label || '') : '') || cityCore || '').trim();
  if (activeCityContext && !normalizeCityText(routeLabel).includes(normalizeCityText(activeCityContext))) {
    routeLabel = `${activeCityContext} · ${routeLabel}`;
  }
  const slideId = getCompactDaySlideId(leg.id, dayIdx);

  const transportLines = dayJourneys.flatMap(journey => {
    const gid = journey.journeyId || journey.id;
    const segs = (gid && journeysByJourneyId.has(gid))
      ? journeysByJourneyId.get(gid)
      : [journey];
    const dayIso = normalizeDate(day.date);
    const lines = [];
    segs.forEach((seg, idx) => {
      const depDate = normalizeDate(seg.departureDate || seg.dayDate || journey.departureDate || journey.dayDate || '');
      const arrDate = normalizeDate(seg.arrivalDate || depDate || journey.arrivalDate || '');
      const isDepartureDay = depDate && depDate === dayIso;
      const isArrivalDay = arrDate && arrDate === dayIso;
      if (!isDepartureDay && !isArrivalDay) return;

      const fromLoc = seg.fromLocation || journey.fromLocation || '';
      const toLoc = seg.toLocation || journey.toLocation || '';
      const route = [fromLoc, toLoc].filter(Boolean).join(' -> ');
      const depTime = seg.departureTime || journey.departureTime || '';
      const arrTime = seg.arrivalTime || journey.arrivalTime || '';
      const isSameDaySegment = isDepartureDay && isArrivalDay && depDate === arrDate;
      const labelPrefix = isSameDaySegment ? 'Leg' : (isDepartureDay ? 'Depart' : 'Arrive');
      const label = stripCompactLeadingEmoji(`${labelPrefix}: ${route || (journey.journeyName || 'Transport')}`);
      const details = formatJourneySubLocationText([seg]);
      const mainLine = renderCompactEmojiLine({
        emoji: getTransportIcon(seg.transportType || journey.transportType),
        text: label,
        duration: depTime || arrTime ? `${depTime || ''}${arrTime ? `-${arrTime}` : ''}` : '',
        cost: getJourneyDisplayCost(journey, journeysByJourneyId) ? formatCurrency(getJourneyDisplayCost(journey, journeysByJourneyId)) : ''
      });
      const subLocsHtml = details ? `<div class="daily-timeline-sub-locations timeline-sub-locations-indented">${renderJourneySubLocationTextHtml(details)}</div>` : '';
      const notesHtml = (seg.notes || journey.notes) ? `<div class="daily-timeline-notes timeline-notes-indented">💬 ${escapeCompactText(seg.notes || journey.notes)}</div>` : '';
      lines.push(`<div class="compact-grouped-item split-item-selectable" onclick="handleSplitItemClick(this, event); ${isEditMode ? `event.stopPropagation(); editJourney('${journey.journeyId || journey.id}');` : ''}" data-item-title="${escapeCompactText(label)}" data-item-type="transport" data-item-transport-type="${escapeCompactText(seg.transportType || journey.transportType || '')}" data-item-location="${escapeCompactText(details || fromLoc || '')}" data-item-time="${escapeCompactText(depTime || '')}" data-item-cost="${escapeCompactText(journey.cost || '')}" data-item-notes="${escapeCompactText(seg.notes || journey.notes || '')}">${mainLine}${subLocsHtml}${notesHtml}</div>`);
    });
    return lines;
  }).join('');

  let accomLines = dayStayInfo.map(info => {
    const label = info.type === 'checkin' ? 'Check-in' : info.type === 'checkout' ? 'Check-out' : 'Staying';
    const mainLine = renderCompactEmojiLine({
      emoji: '🏨',
      text: `${label}: ${info.propertyName || 'Accommodation'}`,
      duration: '',
      cost: info.cost ? formatCurrency(info.cost) : ''
    });
    const stayLoc = info.location ? (() => {
      let loc = info.location;
      const cleanCity = String(day.to).trim();
      if (cleanCity && !loc.toLowerCase().includes(cleanCity.toLowerCase())) {
        loc = `${loc} (${cleanCity})`;
      }
      return `Location: ${loc}`;
    })() : '';
    const subLocsHtml = stayLoc ? `<div class="daily-timeline-sub-locations timeline-sub-locations-indented">${renderJourneySubLocationTextHtml(stayLoc)}</div>` : '';
    const notesHtml = info.notes ? `<div class="daily-timeline-notes timeline-notes-indented">💬 ${escapeCompactText(info.notes)}</div>` : '';
    return `<div class="compact-grouped-item split-item-selectable" onclick="handleSplitItemClick(this, event); ${(typeof isEditMode !== 'undefined' && isEditMode) ? `event.stopPropagation(); openEditStayModal('${info.stayId}');` : ''}" data-item-title="${escapeCompactText(info.propertyName)}" data-item-type="stay" data-item-location="${escapeCompactText(info.location || '')}" data-item-cost="${escapeCompactText(info.cost || '')}" data-item-notes="${escapeCompactText(info.notes || '')}">${mainLine}${subLocsHtml}${notesHtml}</div>`;
  }).join('');

  if (!accomLines) {
    const isLastDay = dayIdx === (leg.days ? leg.days.length - 1 : 0);
    if (!isLastDay) {
       accomLines = `<div class="compact-grouped-item bg-amber-50 dark:bg-amber-900/30 border border-amber-200 dark:border-amber-700 text-amber-700 dark:text-amber-400 px-2.5 py-1.5 text-xs font-semibold cursor-pointer hover:bg-amber-100 dark:hover:bg-amber-900/50 transition-colors" onclick="event.stopPropagation(); if(typeof openAddStayModal === 'function') openAddStayModal('${leg.id}', '${day.date}');">⚠️ Accommodation needed</div>`;
    }
  }

  const activityLines = (day.activityItems || []).map((item, itemIdx) => {
    const doneStyle = item.done ? 'text-decoration:line-through; opacity:0.7;' : '';
    const rawItemText = item.text || item.title || item.name || '';
    const matched = typeof findAssignedSuggestedActivity === 'function'
      ? findAssignedSuggestedActivity(legIndex, dayIdx, rawItemText, item.activityId)
      : null;
    const emoji = getActivityItemEmoji(item, legIndex, dayIdx, '📍', matched);
    let locationVal = item.location || '';
    if (!locationVal && matched && matched.location) {
      locationVal = matched.location;
    }
    const split = getActivityDisplayTitle(rawItemText || (matched && matched.title) || '');
    if (!locationVal) {
      locationVal = split.location;
    }
    const activityLoc = locationVal ? (() => {
      let loc = locationVal;
      const cleanCity = String((typeof cleanCityNavLabel === 'function' ? cleanCityNavLabel(leg.label || '') : '') || day.to || day.from || '').trim();
      if (cleanCity && !loc.toLowerCase().includes(cleanCity.toLowerCase())) {
        loc = `${loc} (${cleanCity})`;
      }
      return `Location: ${loc}`;
    })() : '';
    const subLocsHtml = activityLoc ? `<div class="daily-timeline-sub-locations timeline-sub-locations-indented">${renderJourneySubLocationTextHtml(activityLoc)}</div>` : '';
    let notes = item.notes || '';
    if (!notes && matched && matched.notes) {
      notes = matched.notes;
    }
    const notesHtml = notes ? `<div class="daily-timeline-notes timeline-notes-indented">💬 ${escapeCompactText(notes)}</div>` : '';
    const attList = item.attachments || (matched && matched.attachments) || [];
    const attachmentsHtml = (attList && attList.length > 0 && typeof renderAttachmentsPillsHtml === 'function')
      ? `<div class="activity-attachments-pills mt-1 flex flex-wrap gap-1">${renderAttachmentsPillsHtml(attList)}</div>`
      : '';
    const audioHtml = renderActivityAudioTourMeta(item);
    return `
      <div class="compact-activity-row split-item-selectable" onclick="handleSplitItemClick(this, event)" data-item-title="${escapeCompactText(split.title)}" data-item-type="activity" data-item-location="${escapeCompactText(locationVal)}" data-item-time="${escapeCompactText(item.time || '1 hr')}" data-item-cost="${escapeCompactText(item.cost || '')}" data-item-notes="${escapeCompactText(notes)}" style="${doneStyle}">
        <input
          type="checkbox"
          ${item.done ? 'checked' : ''}
          onchange="toggleActivityCompleted(event, ${legIndex}, ${dayIdx}, ${itemIdx})"
        >
        <div class="compact-activity-copy" ${(typeof isEditMode !== 'undefined' && isEditMode) ? `style="display: flex; flex-direction: column; width: 100%; cursor: pointer;" onclick="event.stopPropagation(); openEditDayActivityModal(${legIndex}, ${dayIdx}, ${itemIdx})"` : `style="display: flex; flex-direction: column; width: 100%;"`}>
          ${renderCompactEmojiLine({
            emoji,
            text: split.title,
            duration: item.time || '1 hr',
            cost: item.cost ? formatCurrency(item.cost) : '',
            done: item.done
          })}
          ${subLocsHtml}
          ${notesHtml}
          ${attachmentsHtml}
        </div>
      </div>
    `;
  }).join('');

  const timelineBlock = renderCompactBlock('', renderDailyTimeline(leg, legIndex, day, dayIdx, { compact: true, journeysByJourneyId }), true);
  const groupedBlock = renderCompactBlock('Grouped Plan', `
        <div class="compact-grouped-plan">
          <section><h5>Transport</h5>${transportLines || '<div class="compact-day-empty">No transport scheduled.</div>'}</section>
          <section><h5>Stay</h5>${accomLines || '<div class="compact-day-empty">No stay linked.</div>'}</section>
          <section><h5>Activities</h5>${activityLines || '<div class="compact-day-empty">Nothing planned yet.</div>'}</section>
        </div>
      `, true);
  const dayNotesHtml = renderCompactDayNotes(leg, legIndex, day, dayIdx);
  const details = `
    ${dayNotesHtml}
    <div class="day-planner-shell day-planner-shell-${useGroupedView ? 'grouped' : 'timeline'}">
      <div class="day-view-panel day-view-panel-${useGroupedView ? 'grouped' : 'timeline'}">
        <div class="detail-block drop-zone" onclick="event.stopPropagation()" ondragover="handleDragOver(event)" ondragleave="handleDragLeave(event)" ondrop="handleDrop(event, ${legIndex}, ${dayIdx})">
        <div class="compact-day-grid">
          ${useGroupedView ? groupedBlock : timelineBlock}
        </div>
        </div>
      </div>
    </div>
  `;
  const dayKey = `${day.day}-${day.date}`;
  const isActive = dayIdx === 0;
  const metrics = getTripDayMetrics(leg.id || legIndex, dayIdx);
  const tripDaySuffix = metrics.globalDayIndex ? ` (#${metrics.globalDayIndex})` : '';
  const tripProgressSuffix = (metrics.globalDayIndex && metrics.totalTripDays) ? ` (#${metrics.globalDayIndex}/${metrics.totalTripDays})` : '';
  const nextDayObj = (Array.isArray(leg.days) && dayIdx + 1 < totalDays) ? leg.days[dayIdx + 1] : null;
  const nextDayDateLabel = nextDayObj ? (typeof formatTripDateForDisplay === 'function' ? formatTripDateForDisplay(nextDayObj.date) : (nextDayObj.date || '')) : '';
  const nextDayJumpChipHtml = nextDayObj ? `
    <button type="button" class="mobile-day-next-jump-chip" onclick="return compactItineraryGoToDay(event, '${escapeCompactText(leg.id)}', ${dayIdx + 1})" title="Jump to Day ${dayIdx + 2}">
      ↓ D${dayIdx + 2}
    </button>
  ` : '';
  const dayScrollBridgeHtml = nextDayObj ? `
    <div class="mobile-day-scroll-bridge" data-next-day-index="${dayIdx + 1}">
      <span class="mobile-day-scroll-bridge-line" aria-hidden="true"></span>
      <button type="button" class="mobile-day-scroll-bridge-btn" onclick="return compactItineraryGoToDay(event, '${escapeCompactText(leg.id)}', ${dayIdx + 1})">
        <span class="mobile-day-scroll-bridge-arrow" aria-hidden="true">↓</span>
        <span>Continue scrolling to <strong>Day ${dayIdx + 2} of ${totalDays}</strong>${nextDayDateLabel ? ` · ${escapeCompactText(nextDayObj.day ? `${nextDayObj.day} ${nextDayDateLabel}` : nextDayDateLabel)}` : ''}</span>
      </button>
      <span class="mobile-day-scroll-bridge-line" aria-hidden="true"></span>
    </div>
  ` : '';

  const dayParity = dayIdx % 2 === 0 ? 'even' : 'odd';
  const compactCounterText = tripProgressSuffix
    ? `#${metrics.globalDayIndex}/${metrics.totalTripDays}`
    : `D${dayIdx + 1}/${totalDays}`;
  const summaryDesc = String(day.desc || '').trim();
  const summaryHtml = (summaryDesc || stayingHeadingNote) ? `
          <div class="compact-day-summary-row">
            ${summaryDesc ? `<span class="compact-day-summary-desc">${escapeCompactText(summaryDesc)}</span>` : ''}
            ${stayingHeadingNote}
          </div>
        ` : '';

  return `
    <section class="compact-day-slide day-card compact-day-slide--${dayParity} ${isActive ? 'is-active open' : ''}" id="${slideId}" data-day-index="${dayIdx}" data-day-parity="${dayParity}" data-leg-index="${legIndex}" data-leg-id="${escapeCompactText(leg.id)}" data-day-key="${escapeCompactText(dayKey)}" ondragover="handleDragOver(event)" ondragleave="handleDragLeave(event)" ondrop="handleDrop(event, ${legIndex}, ${dayIdx})">
      ${renderMobileSurfaceCard({
    cardClass: `compact-day-surface compact-day-surface--${dayParity}`,
    accentColor: leg.colour,
    accentWidth: '6px',
    dateLabel: day.day ? `${dayDateLabel} · ${day.day}` : dayDateLabel,
    title: `Day ${dayIdx + 1}${tripDaySuffix}`,
    subtitle: routeLabel,
    primaryAction: `
      <span class="compact-day-header-chips flex items-center justify-end gap-1 flex-wrap">
        ${typeof renderDayWeatherBadgeHtml === 'function' ? renderDayWeatherBadgeHtml(day.date, toCity || fromCity || leg.label, leg) : ''}
        ${dayTotal ? `<span class="compact-day-amount-chip">${escapeCompactText(dayTotal)}</span>` : ''}
        <span class="compact-day-counter-chip bg-slate-100 dark:bg-slate-700 text-slate-700 dark:text-slate-300 font-semibold px-1.5 py-0.5 rounded-full text-[0.7rem] border border-slate-200 dark:border-slate-600 whitespace-nowrap" title="Day ${dayIdx + 1} of ${totalDays}${tripProgressSuffix}">${compactCounterText}</span>
        <button type="button" class="compact-day-ai-copilot-chip bg-teal-50 hover:bg-teal-100 dark:bg-teal-950/60 dark:hover:bg-teal-900 text-teal-700 dark:text-teal-300 font-medium px-2 py-0.5 rounded-full text-[0.7rem] border border-teal-200 dark:border-teal-800 whitespace-nowrap flex items-center gap-0.5" onclick="event.stopPropagation(); if (typeof openScopedAiCoPilot === 'function') openScopedAiCoPilot(${legIndex}, ${dayIdx});" title="Modify this day with AI">✨ AI</button>
        ${nextDayJumpChipHtml}
      </span>
    `,
    summary: summaryHtml,
    details,
    detailsOpen: true
  })}
      ${dayScrollBridgeHtml}
    </section>
  `;
}

function renderCompactDayPager(leg, legIndex, journeysByJourneyIdMap) {
  const journeysByJourneyId = journeysByJourneyIdMap || getJourneysGroupedByJourneyId();
  const days = Array.isArray(leg.days) ? leg.days : [];
  const totalDays = days.length;
  const pagerKey = `compact-day-${leg.id}`;
  const initialIndex = typeof getMobilePagerActiveIndex === 'function'
      ? getMobilePagerActiveIndex(pagerKey, 0)
      : 0;
  if (totalDays === 0) {
    return `
      <div class="compact-day-pager compact-day-pager-empty" data-pager-key="${escapeCompactText(pagerKey)}">
        <div class="compact-day-empty">No itinerary days available for this leg yet.</div>
      </div>
    `;
  }

  const chips = days.map((day, dayIdx) => {
    const dayDateLabel = typeof formatTripDateForDisplay === 'function' ? formatTripDateForDisplay(day.date) : day.date;
    const slideId = getCompactDaySlideId(leg.id, dayIdx);
    const active = dayIdx === initialIndex;
    const dayMetrics = getTripDayMetrics(leg.id || legIndex, dayIdx);
    const dayTripSuffix = dayMetrics.globalDayIndex ? ` (#${dayMetrics.globalDayIndex})` : '';
    const dayName = day.day || (/^\d{4}-\d{2}-\d{2}$/.test(day.date || '') ? ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'][new Date(day.date + 'T12:00:00Z').getUTCDay()] : '');
    const chipDate = `Day ${dayIdx + 1}${dayTripSuffix}, ${dayName ? `${dayName} ` : ''}${dayDateLabel}`;
    const dayJourneys = getDayJourneys(day.date, day.from, day.to, leg.id);
    const isTravelDay = String(day.from || '').trim().toLowerCase() !== String(day.to || '').trim().toLowerCase();
    const hasTravelJourney = Array.isArray(dayJourneys) && dayJourneys.some(j => {
      const from = String(j?.fromLocation || '').trim().toLowerCase();
      const to = String(j?.toLocation || '').trim().toLowerCase();
      const type = String(j?.transportType || '').trim().toLowerCase();
      return (from && to && from !== to) || type === 'flight' || type === 'plane';
    });
    const cleanChipCity = (val) => {
      const raw = String(val || '').trim();
      if (!raw) return '';
      return (typeof cleanCityNavLabel === 'function' ? cleanCityNavLabel(raw) : raw).replace(/\s*\(trip (start|finish|end)\)/i, '').trim();
    };
    let rawRoute = day.to || day.from || leg.label || 'City';
    let chipRoute = cleanChipCity(rawRoute) || 'City';
    if ((isTravelDay || hasTravelJourney) && Array.isArray(dayJourneys) && dayJourneys.length > 0) {
      const inferJourneyType = (journey) => {
        const type = String(journey?.transportType || '').toLowerCase();
        if (type) return type;
        const blob = [
          journey?.provider,
          journey?.journeyName,
          journey?.notes,
          journey?.fromLocation,
          journey?.toLocation
        ].filter(Boolean).join(' ').toLowerCase();
        if (/(flight|air|airline|airport|terminal|depart|arrive|eva|qantas|jetstar|emirates|lufthansa|scoot|thai airways)/.test(blob)) return 'flight';
        if (/(train|rail|metro|bahn|trenitalia|renfe|jr\b|tgv|intercity)/.test(blob)) return 'train';
        if (/(bus|coach|shuttle)/.test(blob)) return 'bus';
        if (/(ferry|boat|catamaran|ship)/.test(blob)) return 'ferry';
        return 'car';
      };
      const typePriority = { flight: 5, plane: 5, train: 4, rail: 4, bus: 3, ferry: 2, boat: 2, car: 1 };
      let bestJourney = dayJourneys[0];
      let bestType = inferJourneyType(bestJourney);
      let bestScore = typePriority[bestType] || 0;
      dayJourneys.forEach(journey => {
        const t = inferJourneyType(journey);
        const score = typePriority[t] || 0;
        if (score > bestScore) {
          bestJourney = journey;
          bestType = t;
          bestScore = score;
        }
      });
      const icon = typeof getTransportIcon === 'function' ? getTransportIcon(bestType) : '✈️';
      let targetCity = '';
      if (bestJourney && bestJourney.toLocation && cleanChipCity(bestJourney.toLocation) !== cleanChipCity(day.from)) {
        targetCity = bestJourney.toLocation;
      } else if (day.to && cleanChipCity(day.to) !== cleanChipCity(day.from)) {
        targetCity = day.to;
      } else {
        targetCity = bestJourney?.toLocation || day.to || day.from || 'City';
      }
      const rawCityLabel = String(targetCity).trim();
      const cityLabel = cleanChipCity(rawCityLabel) || rawCityLabel;
      chipRoute = `${icon} ${cityLabel}`;
    } else if (isTravelDay || hasTravelJourney) {
      let targetCity = day.to;
      if (cleanChipCity(day.to) === cleanChipCity(day.from)) {
        if (leg.type === 'return') {
          targetCity = (typeof titleData !== 'undefined' && titleData && titleData.homeCity) ? titleData.homeCity : day.to;
        }
      }
      const rawCityLabel = String(day.title || targetCity || day.to || day.from || leg.label || 'City').trim();
      chipRoute = cleanChipCity(rawCityLabel) || rawCityLabel;
    }
    if (day.title) {
      chipRoute = day.title;
    }
    return `
      <button
        type="button"
        class="compact-day-chip${active ? ' active' : ''}"
        style="--day-chip-accent: ${escapeCompactText(leg.colour || '#3b82f6')};"
        data-leg-id="${escapeCompactText(leg.id)}"
        data-day-index="${dayIdx}"
        data-target-slide="${slideId}"
        aria-selected="${active ? 'true' : 'false'}"
        aria-current="${active ? 'true' : 'false'}"
        aria-controls="${slideId}"
        onclick="return compactItineraryGoToDay(event, this.dataset.legId, this.dataset.dayIndex)"
      >
        <span class="compact-day-chip-date">${escapeCompactText(chipDate)}</span>
        <span class="compact-day-chip-route">${escapeCompactText(chipRoute)}</span>
      </button>
    `;
  }).join('');

  const slides = days.map((day, dayIdx) => renderCompactDaySlide({
    leg,
    legIndex,
    day,
    dayIdx,
    totalDays,
    journeysByJourneyIdMap: journeysByJourneyId
  })).join('');

  const nextLeg = (typeof appData !== 'undefined' && Array.isArray(appData)) ? appData[legIndex + 1] : null;
  const nextLegLabel = nextLeg ? (typeof cleanCityNavLabel === 'function' ? cleanCityNavLabel(nextLeg.label || 'Next City') : (nextLeg.label || 'Next City')) : '';
  const nextCityCardHtml = nextLeg ? `
    <div class="mobile-next-city-card" data-next-leg-index="${legIndex + 1}">
      <button type="button" class="mobile-next-city-btn" onclick="return compactItineraryGoToCityIndex(event, ${legIndex + 1})">
        <span class="mobile-next-city-kicker">End of ${escapeCompactText(leg.label || 'this leg')}</span>
        <span class="mobile-next-city-label">Next City: ${escapeCompactText(nextLegLabel)} →</span>
      </button>
    </div>
  ` : '';

  const cleanLegCityLabel = typeof cleanCityNavLabel === 'function'
    ? cleanCityNavLabel(leg.label || 'this city')
    : (leg.label || 'this city');
  const verticalSignalBannerHtml = totalDays > 1 ? `
    <div class="mobile-vertical-days-banner" role="note" aria-label="Vertical day scroll indicator">
      <span class="mobile-vertical-days-badge">📅 ${totalDays} Days in ${escapeCompactText(cleanLegCityLabel || 'City')}</span>
      <button type="button" class="mobile-city-ai-btn bg-purple-50 hover:bg-purple-100 dark:bg-purple-950/60 dark:hover:bg-purple-900 text-purple-700 dark:text-purple-300 font-semibold px-2 py-0.5 rounded-full text-[0.7rem] border border-purple-200 dark:border-purple-800 whitespace-nowrap flex items-center gap-1 shadow-xs cursor-pointer" onclick="event.stopPropagation(); if (typeof openScopedCityAiCoPilot === 'function') openScopedCityAiCoPilot(${legIndex});" title="Modify entire city stay with AI">✨ AI City Stay</button>
      <span class="mobile-vertical-days-cue">↕ Scroll down for each day</span>
    </div>
  ` : '';

  return `
      <div class="compact-day-pager" data-leg-id="${escapeCompactText(leg.id)}" data-total-days="${totalDays}" data-pager-key="${escapeCompactText(pagerKey)}" data-active-index="${initialIndex}">
        <div class="compact-day-rail" role="tablist" aria-label="Days for ${escapeCompactText(leg.label || 'this leg')}">
          ${chips}
        </div>
        ${verticalSignalBannerHtml}
        <div class="compact-day-carousel mobile-city-vertical-timeline" data-leg-id="${escapeCompactText(leg.id)}">
          ${slides}
          ${nextCityCardHtml}
        </div>
      </div>
  `;
}

function syncItineraryMobileHeightContainment(root = document) {
  if (typeof window === 'undefined' || !root) return;
  const isMobile = typeof isMobileViewport === 'function' ? isMobileViewport() : window.innerWidth <= 768;

  if (!isMobile) {
    root.querySelectorAll('.compact-day-carousel, [data-role="mobile-swipe-pager"] [data-role="mobile-swipe-carousel"]').forEach(el => {
      el.style.height = '';
      el.style.minHeight = '';
    });
    return;
  }

  // 1. Clear inline height on vertical city timelines; only constrain legacy non-vertical day carousels
  const dayPagers = root.querySelectorAll('.compact-day-pager');
  dayPagers.forEach(pager => {
    const carousel = pager.querySelector('.compact-day-carousel');
    if (!carousel) return;
    if (carousel.classList.contains('mobile-city-vertical-timeline')) {
      carousel.style.height = '';
      carousel.style.minHeight = '';
      return;
    }
    const activeSlide = pager.querySelector('.compact-day-slide.is-active') || pager.querySelector('.compact-day-slide');
    if (activeSlide) {
      const surface = activeSlide.querySelector('.compact-day-surface');
      const surfaceHeight = surface ? Math.max(surface.offsetHeight, surface.scrollHeight) : 0;
      const slideHeight = Math.max(activeSlide.offsetHeight, activeSlide.scrollHeight);
      const computedHeight = Math.max(slideHeight, surfaceHeight + 16);
      if (computedHeight > 0) {
        carousel.style.height = `${computedHeight}px`;
      }
    }
  });

  // 2. Constrain outer mobile swipe carousels (transport, stays) to their active slide's height
  const syncOuter = () => {
    const pagersSet = new Set();
    if (root && typeof root.querySelectorAll === 'function') {
      root.querySelectorAll('[data-role="mobile-swipe-pager"]').forEach(p => pagersSet.add(p));
    }
    if (typeof document !== 'undefined' && document !== root && typeof document.querySelectorAll === 'function') {
      document.querySelectorAll('[data-role="mobile-swipe-pager"]').forEach(p => pagersSet.add(p));
    }

    pagersSet.forEach(swipePager => {
      const swipeCarousel = swipePager.querySelector('[data-role="mobile-swipe-carousel"]');
      if (!swipeCarousel) return;
      if (swipePager.classList.contains('compact-city-swipe-pager') && swipePager.querySelector('.mobile-city-vertical-timeline')) {
        swipeCarousel.style.height = '';
        swipeCarousel.style.minHeight = '';
        return;
      }

      const activeIndex = Math.max(0, Number(swipePager.dataset.activeIndex || 0));
      const slides = Array.from(swipePager.querySelectorAll('[data-role="mobile-swipe-slide"]'));
      const activeSlide = slides[activeIndex] || swipePager.querySelector('[data-role="mobile-swipe-slide"].is-active') || slides[0];
      if (activeSlide) {
        const card = activeSlide.querySelector('.compact-leg-card, .mobile-surface-card') || activeSlide.firstElementChild || activeSlide;
        const height = Math.max(card.offsetHeight || 0, card.scrollHeight || 0, activeSlide.offsetHeight || 0, activeSlide.scrollHeight || 0);
        if (height > 0) {
          swipeCarousel.style.height = `${height + 8}px`;
        }
      }
    });
  };

  syncOuter();
  if (typeof requestAnimationFrame === 'function') {
    requestAnimationFrame(() => {
      syncOuter();
      setTimeout(syncOuter, 50);
    });
  }
}
window.syncItineraryMobileHeightContainment = syncItineraryMobileHeightContainment;

if (typeof window !== 'undefined' && !window.__itineraryResizeBound) {
  window.__itineraryResizeBound = true;
  let itineraryResizeRaf = null;
  window.addEventListener('resize', () => {
    if (itineraryResizeRaf && typeof cancelAnimationFrame === 'function') {
      cancelAnimationFrame(itineraryResizeRaf);
    }
    if (typeof requestAnimationFrame === 'function') {
      itineraryResizeRaf = requestAnimationFrame(() => {
        itineraryResizeRaf = null;
        if (typeof syncItineraryMobileHeightContainment === 'function') {
          syncItineraryMobileHeightContainment(document);
        }
      });
    } else if (typeof syncItineraryMobileHeightContainment === 'function') {
      syncItineraryMobileHeightContainment(document);
    }
  }, { passive: true });
}

function setupCompactItineraryPagers(root = document) {
  const pagers = root.querySelectorAll('.compact-day-pager');
  pagers.forEach(pager => {
    const carousel = pager.querySelector('.compact-day-carousel');
    const rail = pager.querySelector('.compact-day-rail');
    const slides = Array.from(pager.querySelectorAll('.compact-day-slide'));
    const chips = Array.from(pager.querySelectorAll('.compact-day-chip'));
    const positionLabel = pager.querySelector('[data-role="compact-day-position"]');
    const counterLabel = pager.querySelector('[data-role="compact-day-counter"]');
    const progressFill = pager.querySelector('[data-role="compact-day-progress-fill"]');
    const pagerKey = pager.dataset.pagerKey || '';

    if (!carousel || slides.length === 0) return;

    const total = slides.length;
    let suppressObserver = false;
    let scrollFrame = 0;
    const initialIndex = typeof getMobilePagerActiveIndex === 'function'
        ? getMobilePagerActiveIndex(pagerKey, Number(pager.dataset.activeIndex || 0))
        : Number(pager.dataset.activeIndex || 0);

    const setActive = (nextIndex, isInitial = false) => syncCompactDayPagerState(pager, nextIndex, {
      chips,
      slides,
      total,
      rail,
      positionLabel,
      counterLabel,
      progressFill,
      pagerKey,
      isInitialSetup: isInitial
    });

    const scrollToIndex = nextIndex => {
      const slide = slides[nextIndex];
      if (!slide) return;
      suppressObserver = true;
      if (typeof scrollChildIntoHorizontalView === 'function') {
        scrollChildIntoHorizontalView(carousel, slide, { behavior: 'smooth', align: 'start' });
      } else {
        carousel.scrollTo({
          left: Math.max(0, slide.offsetLeft - carousel.offsetLeft),
          behavior: 'smooth'
        });
      }
      setActive(nextIndex);
      window.setTimeout(() => {
        suppressObserver = false;
      }, 420);
    };

    pager.__compactScrollToIndex = scrollToIndex;
    pager.__compactSetActive = setActive;

    let touchStartX = 0;
    let touchStartY = 0;
    let hasSwipedAdjacent = false;

    const handleGestureEnd = (endX, endY) => {
      if (hasSwipedAdjacent) return;
      const dx = endX - touchStartX;
      const dy = endY - touchStartY;
      if (Math.abs(dx) < 28 || Math.abs(dx) <= Math.abs(dy)) return;
      const atLast = Number(pager.dataset.activeIndex || 0) >= (total - 1);
      const atFirst = Number(pager.dataset.activeIndex || 0) <= 0;
      if (dx < 0 && atLast) {
        moveToAdjacentCityDayPager(pager, 1);
        hasSwipedAdjacent = true;
      }
      if (dx > 0 && atFirst) {
        moveToAdjacentCityDayPager(pager, -1);
        hasSwipedAdjacent = true;
      }
    };

    const handleGestureMove = (currentX, currentY) => {
      if (hasSwipedAdjacent) return;
      const dx = currentX - touchStartX;
      const dy = currentY - touchStartY;
      if (Math.abs(dx) < 40 || Math.abs(dx) <= Math.abs(dy)) return;
      
      const maxScroll = carousel.scrollWidth - carousel.clientWidth;
      
      // If swiping left (trying to scroll right past bounds)
      if (dx < -40 && carousel.scrollLeft >= maxScroll - 5) {
        const atLast = Number(pager.dataset.activeIndex || 0) >= (total - 1);
        if (atLast) {
          moveToAdjacentCityDayPager(pager, 1);
          hasSwipedAdjacent = true;
        }
      }
      // If swiping right (trying to scroll left past bounds)
      if (dx > 40 && carousel.scrollLeft <= 5) {
        const atFirst = Number(pager.dataset.activeIndex || 0) <= 0;
        if (atFirst) {
          moveToAdjacentCityDayPager(pager, -1);
          hasSwipedAdjacent = true;
        }
      }
    };

    const swipeTargets = [carousel, pager, ...slides];
    const bindSwipeEvent = (eventName, handler, opts) => {
      swipeTargets.forEach(target => target.addEventListener(eventName, handler, opts));
    };

    bindSwipeEvent('touchstart', evt => {
      const t = evt.touches && evt.touches[0];
      if (!t) return;
      touchStartX = t.clientX;
      touchStartY = t.clientY;
      hasSwipedAdjacent = false;
    }, { passive: true });

    bindSwipeEvent('touchmove', evt => {
      const t = evt.touches && evt.touches[0];
      if (!t) return;
      handleGestureMove(t.clientX, t.clientY);
    }, { passive: true });

    bindSwipeEvent('touchend', evt => {
      const t = evt.changedTouches && evt.changedTouches[0];
      if (!t) return;
      handleGestureEnd(t.clientX, t.clientY);
    }, { passive: true });

    bindSwipeEvent('touchcancel', evt => {
      const t = evt.changedTouches && evt.changedTouches[0];
      if (!t) return;
      handleGestureEnd(t.clientX, t.clientY);
    }, { passive: true });

    bindSwipeEvent('pointerdown', evt => {
      touchStartX = evt.clientX;
      touchStartY = evt.clientY;
      hasSwipedAdjacent = false;
    }, { passive: true });

    bindSwipeEvent('pointermove', evt => {
      if (evt.buttons > 0) { // dragging active
        handleGestureMove(evt.clientX, evt.clientY);
      }
    }, { passive: true });

    bindSwipeEvent('pointerup', evt => {
      handleGestureEnd(evt.clientX, evt.clientY);
    }, { passive: true });


    const isMobileView = () => typeof isMobileViewport === 'function' ? isMobileViewport() : (typeof window !== 'undefined' && window.innerWidth <= 768);
    const isVerticalTimeline = () => Boolean(isMobileView() && carousel.classList && carousel.classList.contains('mobile-city-vertical-timeline'));

    chips.forEach(chip => {
      chip.addEventListener('click', (evt) => {
        if (isVerticalTimeline()) {
          compactItineraryGoToDay(evt, pager.dataset.legId || '', Number(chip.dataset.dayIndex || 0));
          return;
        }
        scrollToIndex(Number(chip.dataset.dayIndex || 0));
      });
    });

    setActive(initialIndex, true);
    const initialSlide = slides[initialIndex];
    if (carousel && initialSlide && !isVerticalTimeline()) {
      carousel.scrollLeft = Math.max(0, initialSlide.offsetLeft - carousel.offsetLeft);
    }

    const syncFromScroll = () => {
      if (suppressObserver || isVerticalTimeline()) return;
      if (scrollFrame) cancelAnimationFrame(scrollFrame);
      scrollFrame = requestAnimationFrame(() => {
        const center = carousel.scrollLeft + carousel.clientWidth / 2;
        let bestIndex = 0;
        let bestDistance = Number.POSITIVE_INFINITY;

        slides.forEach((slide, idx) => {
          const slideCenter = slide.offsetLeft + slide.offsetWidth / 2;
          const distance = Math.abs(slideCenter - center);
          if (distance < bestDistance) {
            bestDistance = distance;
            bestIndex = idx;
          }
        });

        setActive(bestIndex);
      });
    };

    carousel.addEventListener('scroll', syncFromScroll, { passive: true });

    if ('IntersectionObserver' in window) {
      const observer = new IntersectionObserver(entries => {
        if (suppressObserver || isVerticalTimeline()) return;

        const visibleEntry = entries
            .filter(entry => entry.isIntersecting)
            .sort((a, b) => b.intersectionRatio - a.intersectionRatio)[0];

        if (!visibleEntry) return;
        const nextIndex = Number(visibleEntry.target.dataset.dayIndex || 0);
        if (!Number.isNaN(nextIndex)) {
          setActive(nextIndex);
        }
      }, {
        root: carousel,
        threshold: [0.15, 0.35, 0.6]
      });

      slides.forEach(slide => observer.observe(slide));
      pager.__compactObserver = observer;
    }

    if (typeof ResizeObserver !== 'undefined' && !pager.__heightResizeObserver) {
      const resizeObserver = new ResizeObserver(() => {
        if (typeof syncItineraryMobileHeightContainment === 'function') {
          syncItineraryMobileHeightContainment(pager.closest('#tab-itinerary') || document);
        }
      });
      slides.forEach(slide => resizeObserver.observe(slide));
      pager.__heightResizeObserver = resizeObserver;
    }
  });
}

function captureCompactDayPagerStates(root = document) {
  if (!root) return;
  const isMobile = typeof isMobileViewport === 'function' ? isMobileViewport() : (typeof window !== 'undefined' && window.innerWidth <= 768);
  root.querySelectorAll('.compact-day-pager').forEach(pager => {
    const pagerKey = pager.dataset.pagerKey || '';
    if (!pagerKey || typeof setMobilePagerActiveIndex !== 'function') return;

    const carousel = pager.querySelector('.compact-day-carousel');
    const slides = Array.from(pager.querySelectorAll('.compact-day-slide'));
    if (!carousel || slides.length === 0) return;

    const activeClassIdx = slides.findIndex(s => s.classList.contains('is-active'));
    const activeDataIdx = Number(pager.dataset.activeIndex);
    const fallbackIdx = Number.isFinite(activeDataIdx) && pager.dataset.activeIndex !== undefined
      ? activeDataIdx
      : (activeClassIdx >= 0 ? activeClassIdx : 0);

    const isVerticalTimeline = Boolean(isMobile && carousel.classList && carousel.classList.contains('mobile-city-vertical-timeline'));
    const hasHorizontalLayout = !isVerticalTimeline && (
      carousel.scrollLeft > 0 ||
      slides.some((s, i) => i > 0 && s.offsetLeft > slides[0].offsetLeft)
    );

    if (!hasHorizontalLayout) {
      setMobilePagerActiveIndex(pagerKey, Math.max(0, Math.min(slides.length - 1, fallbackIdx)));
      return;
    }

    let bestIndex = fallbackIdx;
    let bestDistance = Number.POSITIVE_INFINITY;
    slides.forEach((slide, index) => {
      const distance = Math.abs((slide.offsetLeft - carousel.offsetLeft) - carousel.scrollLeft);
      if (distance < bestDistance) {
        bestDistance = distance;
        bestIndex = index;
      }
    });
    setMobilePagerActiveIndex(pagerKey, bestIndex);
  });
}

function restoreCompactDayPagerScrollPositions(root = document) {
  if (!root) return;
  const isMobile = typeof isMobileViewport === 'function' ? isMobileViewport() : (typeof window !== 'undefined' && window.innerWidth <= 768);
  root.querySelectorAll('.compact-day-pager').forEach(pager => {
    const carousel = pager.querySelector('.compact-day-carousel');
    const slides = Array.from(pager.querySelectorAll('.compact-day-slide'));
    if (!carousel || slides.length === 0) return;
    if (isMobile && carousel.classList && carousel.classList.contains('mobile-city-vertical-timeline')) return;

    const pagerKey = pager.dataset.pagerKey || '';
    const activeIndex = typeof getMobilePagerActiveIndex === 'function'
        ? getMobilePagerActiveIndex(pagerKey, Number(pager.dataset.activeIndex || 0))
        : Number(pager.dataset.activeIndex || 0);
    const safeIndex = Math.max(0, Math.min(slides.length - 1, Number(activeIndex) || 0));
    const slide = slides[safeIndex];
    carousel.scrollLeft = Math.max(0, slide.offsetLeft - carousel.offsetLeft);
  });
}

function syncCompactDayPagerState(pager, nextIndex, context = {}) {
  if (!pager) return;

  const chips = context.chips || Array.from(pager.querySelectorAll('.compact-day-chip'));
  const slides = context.slides || Array.from(pager.querySelectorAll('.compact-day-slide'));
  const total = Math.max(1, context.total || slides.length || 1);
  const rail = context.rail || pager.querySelector('.compact-day-rail');
  const positionLabel = context.positionLabel || pager.querySelector('[data-role="compact-day-position"]');
  const counterLabel = context.counterLabel || pager.querySelector('[data-role="compact-day-counter"]');
  const progressFill = context.progressFill || pager.querySelector('[data-role="compact-day-progress-fill"]');
  const pagerKey = context.pagerKey || pager.dataset.pagerKey || '';
  const safeIndex = Math.max(0, Math.min(total - 1, Number(nextIndex) || 0));

  slides.forEach((slide, idx) => {
    const active = idx === safeIndex;
    slide.classList.toggle('is-active', active);
    slide.classList.toggle('open', active);
  });

  chips.forEach((chip, idx) => {
    const active = idx === safeIndex;
    chip.classList.toggle('active', active);
    chip.classList.toggle('is-active', active);
    chip.setAttribute('aria-selected', active ? 'true' : 'false');
    chip.setAttribute('aria-current', active ? 'true' : 'false');
  });

  const legId = pager.dataset.legId || '';
  const metrics = getTripDayMetrics(legId, safeIndex);
  const tripDayPositionSuffix = (metrics.globalDayIndex && metrics.totalTripDays) ? ` (#${metrics.globalDayIndex}/${metrics.totalTripDays})` : '';
  if (positionLabel) positionLabel.textContent = `Day ${safeIndex + 1} of ${total}${tripDayPositionSuffix}`;
  if (counterLabel) counterLabel.textContent = `${safeIndex + 1}/${total}${tripDayPositionSuffix}`;
  if (progressFill) progressFill.style.width = `${((safeIndex + 1) / total) * 100}%`;
  pager.dataset.activeIndex = String(safeIndex);
  if (pagerKey && typeof setMobilePagerActiveIndex === 'function') {
    setMobilePagerActiveIndex(pagerKey, safeIndex);
  }

  const activeChip = chips[safeIndex];
  if (rail && activeChip) {
    const scrollBehavior = context.isInitialSetup ? 'auto' : 'smooth';
    if (typeof scrollChildIntoHorizontalView === 'function') {
      scrollChildIntoHorizontalView(rail, activeChip, { behavior: scrollBehavior, align: 'center' });
    } else {
      rail.scrollTo({
        left: Math.max(0, activeChip.offsetLeft - rail.offsetLeft - (rail.clientWidth - activeChip.offsetWidth) / 2),
        behavior: scrollBehavior
      });
    }
  }

  if (typeof syncItineraryMobileHeightContainment === 'function') {
    syncItineraryMobileHeightContainment(pager.closest('#tab-itinerary') || document);
  }

  let legIdx = -1;
  if (typeof appData !== 'undefined' && Array.isArray(appData)) {
    legIdx = appData.findIndex(l => String(l.id) === String(legId));
  }
  if (!context.isInitialSetup && legIdx >= 0) {
    window.__selectedDayContext = { legIndex: legIdx, dayIndex: safeIndex };
    if (typeof syncDesktopSplitToDayInView === 'function' && typeof window !== 'undefined' && window.innerWidth >= 1024) {
      syncDesktopSplitToDayInView(true, window.__selectedDayContext);
    }
  }
}

function compactItineraryGoToDay(event, legId, dayIndex) {
  if (event) {
    if (event.cancelable && typeof event.preventDefault === 'function') {
      event.preventDefault();
    }
    if (typeof event.stopPropagation === 'function') {
      event.stopPropagation();
    }
  }

  const nextIndex = Math.max(0, Number(dayIndex) || 0);
  let legIndex = -1;
  if (typeof appData !== 'undefined' && Array.isArray(appData)) {
    legIndex = appData.findIndex(l => String(l.id) === String(legId));
  }
  if (legIndex >= 0) {
    window.__selectedDayContext = { legIndex, dayIndex: nextIndex };
  }

  const isMobile = typeof isMobileViewport === 'function' ? isMobileViewport() : (typeof window !== 'undefined' && window.innerWidth <= 768);
  const pager = Array.from(document.querySelectorAll('.compact-day-pager')).find(el => el.dataset.legId === String(legId));
  if (pager) {
    const carousel = pager.querySelector('.compact-day-carousel');
    const slide = pager.querySelector(`.compact-day-slide[data-day-index="${nextIndex}"]`);
    const isVertical = Boolean(isMobile && carousel && carousel.classList && carousel.classList.contains('mobile-city-vertical-timeline'));
    if (isVertical) {
      syncCompactDayPagerState(pager, nextIndex);
      if (slide && typeof slide.scrollIntoView === 'function') {
        slide.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }
    } else if (typeof pager.__compactScrollToIndex === 'function') {
      pager.__compactScrollToIndex(nextIndex);
    } else {
      syncCompactDayPagerState(pager, nextIndex);
      if (carousel && slide) {
        carousel.scrollTo({
          left: Math.max(0, slide.offsetLeft - carousel.offsetLeft),
          behavior: 'smooth'
        });
      }
    }

    if (typeof window !== 'undefined' && !isVertical) {
      const pagerRect = pager.getBoundingClientRect();
      if (pagerRect.top < 60) {
        const targetTop = window.scrollY + pagerRect.top - 60;
        window.scrollTo({ top: Math.max(0, targetTop), behavior: 'smooth' });
      }
    }
  }

  if (typeof syncDesktopSplitToDayInView === 'function' && typeof window !== 'undefined' && window.innerWidth >= 1024) {
    syncDesktopSplitToDayInView(true, window.__selectedDayContext);
  }
  return false;
}

function compactItineraryGoToCityIndex(event, targetLegIndex) {
  if (event) {
    if (event.cancelable && typeof event.preventDefault === 'function') {
      event.preventDefault();
    }
    if (typeof event.stopPropagation === 'function') {
      event.stopPropagation();
    }
  }
  const idx = Math.max(0, Number(targetLegIndex) || 0);
  if (typeof setMobilePagerActiveIndex === 'function') {
    setMobilePagerActiveIndex('compact-city-swipe', idx);
  }
  const cityPager = document.querySelector('.compact-city-swipe-pager[data-role="mobile-swipe-pager"]');
  if (cityPager) {
    cityPager.dataset.activeIndex = String(idx);
    if (typeof cityPager.__mobileSwipeSetActive === 'function') {
      cityPager.__mobileSwipeSetActive(idx);
    } else {
      const slides = Array.from(cityPager.querySelectorAll('[data-role="mobile-swipe-slide"]'));
      slides.forEach((s, i) => s.classList.toggle('is-active', i === idx));
    }
    if (typeof cityPager.__syncCityByIndex === 'function') {
      cityPager.__syncCityByIndex(idx);
    }
  } else {
    const cityChip = document.querySelector(`.compact-city-chip[data-slide-index="${idx}"]`);
    if (cityChip && typeof cityChip.click === 'function') {
      cityChip.click();
    }
  }
  if (typeof window !== 'undefined' && typeof window.scrollTo === 'function') {
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }
  return false;
}
if (typeof window !== 'undefined') {
  window.compactItineraryGoToCityIndex = compactItineraryGoToCityIndex;
}

function setupMobileVerticalDayScrollSpy(root = document) {
  if (typeof window === 'undefined' || !root) return;
  const cityPager = root.querySelector ? root.querySelector('.compact-city-swipe-pager') : null;
  const swipeTarget = (root.querySelector ? root.querySelector('.compact-city-swipe-root') : null) || cityPager;
  if (cityPager && swipeTarget && !cityPager.__citySwipeGestureBound) {
    cityPager.__citySwipeGestureBound = true;
    let startX = 0;
    let startY = 0;
    let ignoreSwipe = false;
    swipeTarget.addEventListener('touchstart', (e) => {
      const t = e.touches && e.touches[0];
      if (!t) return;
      const target = e.target;
      ignoreSwipe = Boolean(target && typeof target.closest === 'function' && target.closest('.compact-day-rail, .city-nav-list, input, textarea, select'));
      startX = t.clientX;
      startY = t.clientY;
    }, { passive: true });
    swipeTarget.addEventListener('touchend', (e) => {
      if (ignoreSwipe) return;
      const t = e.changedTouches && e.changedTouches[0];
      if (!t) return;
      const dx = t.clientX - startX;
      const dy = t.clientY - startY;
      if (Math.abs(dx) < 48 || Math.abs(dx) < Math.abs(dy) * 1.4) return;
      const slides = Array.from(cityPager.querySelectorAll('[data-role="mobile-swipe-slide"]'));
      if (slides.length <= 1) return;
      const currentIdx = Math.max(0, slides.findIndex(s => s.classList.contains('is-active')));
      const nextIdx = dx < 0 ? currentIdx + 1 : currentIdx - 1;
      if (nextIdx >= 0 && nextIdx < slides.length) {
        compactItineraryGoToCityIndex(e, nextIdx);
      }
    }, { passive: true });
  }

  if (!('IntersectionObserver' in window)) return;
  const pagers = root.querySelectorAll('.compact-day-pager');
  pagers.forEach(pager => {
    const carousel = pager.querySelector('.compact-day-carousel.mobile-city-vertical-timeline');
    if (!carousel) return;
    const slides = Array.from(carousel.querySelectorAll('.compact-day-slide'));
    if (slides.length <= 1) return;
    if (pager.__verticalScrollSpyObserver && typeof pager.__verticalScrollSpyObserver.disconnect === 'function') {
      pager.__verticalScrollSpyObserver.disconnect();
    }
    const observer = new IntersectionObserver(entries => {
      const isMobile = typeof isMobileViewport === 'function' ? isMobileViewport() : window.innerWidth <= 768;
      if (!isMobile) return;
      const visible = entries
        .filter(e => e.isIntersecting)
        .sort((a, b) => b.intersectionRatio - a.intersectionRatio)[0];
      if (!visible) return;
      const dayIdx = Number(visible.target.dataset.dayIndex || 0);
      if (Number.isFinite(dayIdx) && Number(pager.dataset.activeIndex || 0) !== dayIdx) {
        syncCompactDayPagerState(pager, dayIdx);
      }
    }, {
      root: null,
      rootMargin: '-20% 0px -60% 0px',
      threshold: [0.15, 0.4]
    });
    slides.forEach(slide => observer.observe(slide));
    pager.__verticalScrollSpyObserver = observer;
  });
}
if (typeof window !== 'undefined') {
  window.setupMobileVerticalDayScrollSpy = setupMobileVerticalDayScrollSpy;
}

function renderCompactLegCard(leg, legIndex, journeysByJourneyIdMap) {
  const journeysByJourneyId = journeysByJourneyIdMap || getJourneysGroupedByJourneyId();
  const daysCount = Array.isArray(leg.days) ? leg.days.length : 0;
  const nightLabel = getLegNightSummary(leg).label;
  const legCost = getLegTotalCost(leg);
  const firstDay = leg.days && leg.days[0];
  const lastDay = leg.days && leg.days[daysCount - 1];
  const metrics = getTripDayMetrics(leg.id || legIndex);
  const legDateRange = firstDay && lastDay
      ? (firstDay.date === lastDay.date ? (typeof formatTripDateForDisplay === 'function' ? formatTripDateForDisplay(firstDay.date) : firstDay.date) : `${typeof formatTripDateForDisplay === 'function' ? formatTripDateForDisplay(firstDay.date) : firstDay.date} - ${typeof formatTripDateForDisplay === 'function' ? formatTripDateForDisplay(lastDay.date) : lastDay.date}`)
      : (firstDay ? (typeof formatTripDateForDisplay === 'function' ? formatTripDateForDisplay(firstDay.date) : firstDay.date) : '');
  const routeLabel = firstDay && lastDay
      ? (firstDay.date === lastDay.date ? `${firstDay.day || 'Day'} ${firstDay.date}` : `${firstDay.day || 'Day'} ${firstDay.date} - ${lastDay.day || 'Day'} ${lastDay.date}`)
      : `${daysCount} day${daysCount !== 1 ? 's' : ''}`;
  const legLabel = leg.label && !/^trip leg$/i.test(String(leg.label).trim())
      ? leg.label
      : '';
  const displayLegLabel = getLegHeaderLabelWithFlag(legLabel || routeLabel || `Leg ${legIndex + 1}`);

  return `
    <article class="compact-leg-card">
      <div class="leg-header compact-leg-header" style="background:${escapeHtmlText(leg.colour)}; cursor:pointer;" onclick="toggleLeg(this)">
        <div class="compact-leg-header-line">
          <span class="compact-leg-date">${escapeHtmlText(legDateRange || '-')}</span>
          <h2 class="compact-leg-label">${escapeHtmlText(displayLegLabel)}</h2>
          <span class="bg-slate-100 dark:bg-slate-700 text-slate-700 dark:text-slate-300 font-bold px-2 py-0.5 rounded-full text-[0.8rem] shadow-sm border border-slate-200 dark:border-slate-600">${formatCurrency(legCost)}</span>
          <span class="compact-leg-night-count">${escapeHtmlText(nightLabel)}</span>
          ${metrics.legTripDayRange ? `<span class="compact-leg-trip-days-badge bg-white/20 text-white font-semibold px-2.5 py-0.5 rounded-full text-[0.78rem] tracking-wide border border-white/30 whitespace-nowrap">${escapeHtmlText(metrics.legTripDayRange)}</span>` : ''}
          <span class="leg-chevron ml-auto" style="color: white; font-size: 1.2rem;">&#9660;</span>
        </div>
      </div>
      <div class="compact-leg-body leg-content">
        <div class="compact-tips-food-col flex flex-col gap-3.5">
          ${renderCompactTipsCard(leg, legIndex)}
          ${renderCompactFoodQuestCard(leg, legIndex)}
        </div>
        ${renderCompactActivitiesCard(leg, legIndex)}
        ${renderCompactDayPager(leg, legIndex, journeysByJourneyId)}
      </div>
    </article>
  `;
}

function renderCompactLegDateRangeHtml(firstDay, lastDay) {
  const firstDateFormatted = firstDay ? (typeof formatTripDateForDisplay === 'function' ? formatTripDateForDisplay(firstDay.date) : firstDay.date) : '';
  const lastDateFormatted = lastDay ? (typeof formatTripDateForDisplay === 'function' ? formatTripDateForDisplay(lastDay.date) : lastDay.date) : '';
  return firstDay && lastDay && firstDateFormatted !== lastDateFormatted
      ? `${escapeHtmlText(firstDateFormatted)} &rarr; ${escapeHtmlText(lastDateFormatted)}`
      : escapeHtmlText(firstDateFormatted || '—');
}

function getCompactLegDisplayLabel(leg, legIndex, firstDay, lastDay, daysCount) {
  const routeLabel = firstDay && lastDay
      ? (firstDay.date === lastDay.date ? `${firstDay.day || 'Day'} ${firstDay.date}` : `${firstDay.day || 'Day'} ${firstDay.date} - ${lastDay.day || 'Day'} ${lastDay.date}`)
      : `${daysCount} day${daysCount !== 1 ? 's' : ''}`;
  const legLabel = leg.label && !/^trip leg$/i.test(String(leg.label).trim())
      ? leg.label
      : '';
  return getLegHeaderLabelWithFlag(legLabel || routeLabel || `Leg ${legIndex + 1}`);
}

function renderCompactCitySlide(entry, legIndex, journeysByJourneyIdMap, activeCityIndex = 0) {
  const journeysByJourneyId = journeysByJourneyIdMap || getJourneysGroupedByJourneyId();
  const leg = entry.leg || entry;
  const daysCount = Array.isArray(leg.days) ? leg.days.length : 0;
  const nightLabel = getLegNightSummary(leg).label;
  const legCost = getLegTotalCost(leg);
  const firstDay = leg.days && leg.days[0];
  const lastDay = leg.days && leg.days[daysCount - 1];
  const metrics = getTripDayMetrics(leg.id || legIndex);

  const legDateRangeHtml = renderCompactLegDateRangeHtml(firstDay, lastDay);
  const displayLegLabel = entry.displayLabel || getCompactLegDisplayLabel(leg, legIndex, firstDay, lastDay, daysCount);

  const legCard = `
    <article class="compact-leg-card">
      <div class="leg-header compact-leg-header" style="background:${escapeHtmlText(leg.colour)}; cursor:default;">
        <div class="compact-leg-header-line">
          <span class="compact-leg-date">${legDateRangeHtml}</span>
          <h2 class="compact-leg-label">${escapeHtmlText(displayLegLabel)}</h2>
          <span class="bg-slate-100 dark:bg-slate-700 text-slate-700 dark:text-slate-300 font-bold px-2 py-0.5 rounded-full text-[0.8rem] shadow-sm border border-slate-200 dark:border-slate-600">${formatCurrency(legCost)}</span>
          <span class="compact-leg-night-count">${escapeHtmlText(nightLabel)}</span>
          ${metrics.legTripDayRange ? `<span class="compact-leg-trip-days-badge hidden sm:inline-flex bg-white/20 text-white font-semibold px-2.5 py-0.5 rounded-full text-[0.72rem] tracking-wide border border-white/30 whitespace-nowrap">${escapeHtmlText(metrics.legTripDayRange)}</span>` : ''}
        </div>
      </div>
      <div class="compact-leg-body">
        ${renderCompactMobileLegInfoCluster(leg, legIndex)}
        ${renderCompactDayPager(leg, legIndex, journeysByJourneyId)}
      </div>
    </article>
  `;

  const legId = entry.legId || leg.id || `leg-${legIndex}`;
  return `
    <div id="city-slide-${legIndex}" class="mobile-swipe-slide compact-city-slide ${legIndex === activeCityIndex ? 'is-active' : ''}" data-role="mobile-swipe-slide" data-slide-index="${legIndex}" data-leg-id="${escapeHtmlText(legId)}" data-city-id="${escapeHtmlText(entry.cityId || '')}">
      ${legCard}
    </div>
  `;
}

function renderCompactCityChip(entry, legIndex, journeysByJourneyIdMap, activeCityIndex = 0) {
  const journeysByJourneyId = journeysByJourneyIdMap || getJourneysGroupedByJourneyId();
  const leg = entry.leg || entry;
  const daysCount = Array.isArray(leg.days) ? leg.days.length : 0;
  const nightLabel = getLegNightSummary(leg).label;
  const firstDay = leg.days && leg.days[0];
  const lastDay = leg.days && leg.days[daysCount - 1];
  const metrics = getTripDayMetrics(leg.id || legIndex);

  const displayLegLabel = entry.displayLabel || getCompactLegDisplayLabel(leg, legIndex, firstDay, lastDay, daysCount);

  const chipDateRangeHtml = firstDay && lastDay && firstDay.date !== lastDay.date
      ? `${escapeHtmlText(firstDay.date)} &rarr; ${escapeHtmlText(lastDay.date)}`
      : escapeHtmlText(firstDay ? firstDay.date : 'Trip');

  const flightTimeLabel = getLegFlightButtonTimeLabel(leg, journeysByJourneyId);
  const routeDetail = [flightTimeLabel || nightLabel, metrics.legTripDayRangeShort].filter(Boolean).join(' · ');
  const legId = entry.legId || leg.id || `leg-${legIndex}`;

  return `
    <button type="button" class="mobile-swipe-chip compact-city-chip" style="--day-chip-accent:${escapeHtmlText(leg.colour || '#0ea5e9')};" data-role="mobile-swipe-chip" data-slide-index="${legIndex}" data-leg-id="${escapeHtmlText(legId)}" aria-controls="city-slide-${legIndex}" aria-selected="${legIndex === activeCityIndex ? 'true' : 'false'}">
      <span class="mobile-swipe-chip-eyebrow">${chipDateRangeHtml}</span>
      <span class="mobile-swipe-chip-title">${escapeHtmlText(displayLegLabel)}</span>
      <span class="mobile-swipe-chip-route">${escapeHtmlText(routeDetail)}</span>
    </button>
  `;
}

function renderCompactActiveCityHeader(firstLegOrEntry, activeIndex = 0) {
  if (!firstLegOrEntry) return '';
  const firstLeg = firstLegOrEntry.leg || firstLegOrEntry;

  const daysCount = Array.isArray(firstLeg.days) ? firstLeg.days.length : 0;
  const nightLabel = getLegNightSummary(firstLeg).label;
  const legCost = getLegTotalCost(firstLeg);
  const firstDay = firstLeg.days && firstLeg.days[0];
  const lastDay = firstLeg.days && firstLeg.days[daysCount - 1];
  const metrics = getTripDayMetrics(firstLeg.id || activeIndex);

  const legDateRangeHtml = renderCompactLegDateRangeHtml(firstDay, lastDay);
  const displayLegLabel = firstLegOrEntry.displayLabel || getCompactLegDisplayLabel(firstLeg, activeIndex, firstDay, lastDay, daysCount);

  return `
    <div id="compactActiveCityHeader" class="active-city-sticky-header leg-header compact-leg-header" style="background:${escapeHtmlText(firstLeg.colour || '#0ea5e9')}; cursor:default;">
      <div class="compact-leg-header-line">
        <span class="compact-leg-date">${legDateRangeHtml}</span>
        <h2 class="compact-leg-label">${escapeHtmlText(displayLegLabel)}</h2>
        <span class="bg-slate-100 dark:bg-slate-700 text-slate-700 dark:text-slate-300 font-bold px-2 py-0.5 rounded-full text-[0.8rem] shadow-sm border border-slate-200 dark:border-slate-600">${formatCurrency(legCost)}</span>
        <span class="compact-leg-night-count">${escapeHtmlText(nightLabel)}</span>
        ${metrics.legTripDayRange ? `<span class="compact-leg-trip-days-badge hidden sm:inline-flex bg-white/20 text-white font-semibold px-2.5 py-0.5 rounded-full text-[0.72rem] tracking-wide border border-white/30 whitespace-nowrap">${escapeHtmlText(metrics.legTripDayRange)}</span>` : ''}
      </div>
    </div>
  `;
}

function createCompactCitySwipeElement(mobileLegSequence, journeysByJourneyId) {
  const savedIndex = typeof getMobilePagerActiveIndex === 'function'
    ? getMobilePagerActiveIndex('compact-city-swipe', 0)
    : 0;
  const activeCityIndex = Math.max(0, Math.min(Math.max(0, mobileLegSequence.length - 1), Number(savedIndex) || 0));
  const slidesHtml = mobileLegSequence.map((entry, legIndex) => renderCompactCitySlide(entry, legIndex, journeysByJourneyId, activeCityIndex));
  const railHtml = mobileLegSequence.map((entry, legIndex) => renderCompactCityChip(entry, legIndex, journeysByJourneyId, activeCityIndex));

  const activeEntry = mobileLegSequence[activeCityIndex] || mobileLegSequence[0];
  const activeStickyHeaderHtml = activeEntry ? renderCompactActiveCityHeader(activeEntry, activeCityIndex) : '';

  const pagerRoot = document.createElement('div');
  pagerRoot.className = 'compact-city-swipe-root';
  pagerRoot.innerHTML = activeStickyHeaderHtml + renderMobileSwipePager({
    pagerClass: 'compact-city-swipe-pager',
    pagerKey: 'compact-city-swipe',
    syncCityNav: true,
    positionPrefix: 'Trip',
    railHtml: railHtml.join(''),
    slidesHtml: slidesHtml.join(''),
    ariaLabel: 'Itinerary city cards'
  });

  return pagerRoot;
}

function buildCompactItinerary() {
  const container = document.getElementById('itinerary');
  if (!container) return;

  container.innerHTML = '';

  const journeysByJourneyId = getJourneysGroupedByJourneyId();
  const mobileLegSequence = getCompactMobileLegSequence();
  const pagerRoot = createCompactCitySwipeElement(mobileLegSequence, journeysByJourneyId);

  container.appendChild(pagerRoot);
  setupMobileSwipePagers(container);
  setupCompactItineraryPagers(container);
  setupCompactCityNavSync(container);
  setupMobileVerticalDayScrollSpy(container);
  if (typeof syncItineraryMobileHeightContainment === 'function') {
    syncItineraryMobileHeightContainment(container);
  }
}

function getLegFlightButtonTimeLabel(leg, journeysByJourneyIdMap) {
  if (!leg) return '';
  const byJourneyId = journeysByJourneyIdMap || getJourneysGroupedByJourneyId();

  const isFlight = entry => {
    const type = String(entry?.transportType || '').toLowerCase();
    if (type === 'flight' || type === 'plane') return true;
    const blob = [
      entry?.provider,
      entry?.journeyName,
      entry?.notes,
      entry?.fromLocation,
      entry?.toLocation
    ].filter(Boolean).join(' ').toLowerCase();
    return /(flight|air|airline|airport|terminal|depart|arrive|eva|qantas|jetstar|emirates|lufthansa|scoot|thai airways)/.test(blob);
  };

  const firstSegments = [];
  const lastSegments = [];
  byJourneyId.forEach(segments => {
    if (segments.length > 0) {
      const first = segments[0];
      if ((!leg.id || first.legId === leg.id) && isFlight(first)) {
        firstSegments.push(first);
        lastSegments.push(segments[segments.length - 1]);
      }
    }
  });

  if (firstSegments.length === 0) return '';

  const firstFlight = firstSegments.sort((a, b) => getTimelineScore(a.departureDate || a.dayDate, a.departureTime || '', Number.MAX_SAFE_INTEGER) - getTimelineScore(b.departureDate || b.dayDate, b.departureTime || '', Number.MAX_SAFE_INTEGER))[0];
  const lastFlight = lastSegments.sort((a, b) => getTimelineScore(b.arrivalDate || b.departureDate || b.dayDate, b.arrivalTime || b.departureTime || '', Number.MIN_SAFE_INTEGER) - getTimelineScore(a.arrivalDate || a.departureDate || a.dayDate, a.arrivalTime || a.departureTime || '', Number.MIN_SAFE_INTEGER))[0];

  const depTime = String(firstFlight?.departureTime || '').trim();
  const arrTime = String(lastFlight?.arrivalTime || lastFlight?.departureTime || '').trim();
  if (depTime && arrTime) return `${depTime} -> ${arrTime}`;
  return depTime || arrTime || '';
}

let compactCityPagerTransitionLockUntil = 0;

function moveToAdjacentCityDayPager(currentPager, direction) {
  const now = Date.now();
  if (now < compactCityPagerTransitionLockUntil) return;
  compactCityPagerTransitionLockUntil = now + 320;

  const cityPager = document.querySelector('.compact-city-swipe-pager[data-role="mobile-swipe-pager"]');
  if (!cityPager) return;
  const citySlides = Array.from(cityPager.querySelectorAll('.compact-city-slide[data-slide-index]'));
  const currentCitySlide = currentPager?.closest?.('.compact-city-slide[data-slide-index]');
  let activeCityIndex = Number(currentCitySlide?.dataset?.slideIndex);
  if (!Number.isFinite(activeCityIndex)) {
    activeCityIndex = citySlides.findIndex(slide => slide.classList.contains('is-active'));
  }
  if (activeCityIndex === -1) {
    activeCityIndex = Math.max(0, Math.min(citySlides.length - 1, Number(cityPager.dataset.activeIndex || 0)));
  }
  const nextCityIndex = activeCityIndex + Number(direction || 0);
  if (nextCityIndex < 0 || nextCityIndex >= citySlides.length) return;

  const nextCitySlide = citySlides[nextCityIndex];
  const carousel = cityPager.querySelector('[data-role="mobile-swipe-carousel"]');
  if (carousel && nextCitySlide) {
    if (typeof scrollChildIntoHorizontalView === 'function') {
      scrollChildIntoHorizontalView(carousel, nextCitySlide, { behavior: 'smooth', align: 'start' });
    } else {
      carousel.scrollTo({
        left: Math.max(0, nextCitySlide.offsetLeft - carousel.offsetLeft),
        behavior: 'smooth'
      });
    }
  }
  cityPager.dataset.activeIndex = String(nextCityIndex);
  if (typeof setMobilePagerActiveIndex === 'function') {
    setMobilePagerActiveIndex(cityPager.dataset.pagerKey || 'compact-city-swipe', nextCityIndex);
  }

  if (typeof cityPager.__mobileSwipeSetActive === 'function') {
    cityPager.__mobileSwipeSetActive(nextCityIndex);
  }
  if (typeof cityPager.__syncCityByIndex === 'function') {
    cityPager.__syncCityByIndex(nextCityIndex);
  }

  // Instantly synchronize active states for seamless transition
  citySlides.forEach((slide, idx) => {
    slide.classList.toggle('is-active', idx === nextCityIndex);
  });
  const cityChips = Array.from(cityPager.querySelectorAll('[data-role="mobile-swipe-chip"]'));
  cityChips.forEach((chip, idx) => {
    const active = idx === nextCityIndex;
    chip.classList.toggle('active', active);
    chip.setAttribute('aria-selected', active ? 'true' : 'false');
  });
  const progressFill = cityPager.querySelector('[data-role="mobile-swipe-progress"]');
  if (progressFill) {
    progressFill.style.width = `${((nextCityIndex + 1) / citySlides.length) * 100}%`;
  }
  const nextCitySlideLegId = nextCitySlide?.dataset.legId || '';
  const nextCitySlideId = nextCitySlide?.dataset.cityId || '';
  if (nextCitySlideLegId && typeof updateCityNavActiveState === 'function') {
    updateCityNavActiveState(nextCitySlideLegId);
  } else if (nextCitySlideId && typeof highlightCityNavByCityId === 'function') {
    highlightCityNavByCityId(nextCitySlideId);
  }

  const nextDayPager = nextCitySlide ? nextCitySlide.querySelector('.compact-day-pager') : null;
  if (!nextDayPager) return;
  const targetDayIndex = direction > 0 ? 0 : Math.max(0, Number(nextDayPager.dataset.totalDays || 1) - 1);
  
  setTimeout(() => {
    if (typeof nextDayPager.__compactScrollToIndex === 'function') {
      nextDayPager.__compactScrollToIndex(targetDayIndex);
    } else if (typeof nextDayPager.__compactSetActive === 'function') {
      nextDayPager.__compactSetActive(targetDayIndex);
    } else {
      syncCompactDayPagerState(nextDayPager, targetDayIndex);
    }
  }, 100);
}

function getCompactMobileLegSequence() {
  const chronoSeq = (typeof getChronologicalLegSequence === 'function')
    ? getChronologicalLegSequence()
    : [];

  const legsOnly = chronoSeq.filter(item => item && item.type === 'leg');
  if (legsOnly.length > 0) {
    return legsOnly.map(item => ({
      leg: item.leg,
      legId: item.legId,
      cityId: item.cityId,
      cityName: item.cityName,
      displayLabel: item.displayLabel,
      flag: item.flag,
      colour: item.colour
    }));
  }

  const baseLegs = Array.isArray(appData) ? appData : [];
  const baseEntries = baseLegs.map((leg, idx) => {
    const firstDay = Array.isArray(leg.days) && leg.days[0] ? leg.days[0] : null;
    const cleanName = cleanCityNavLabel(leg.label || firstDay?.to || firstDay?.from || '');
    const strippedLegId = String(leg.id || '').replace(/^(city|leg)-/, '');
    const fallbackId = leg.cityId || (strippedLegId ? `city-${strippedLegId}` : '');
    let matchedCity = typeof getCityByName === 'function' ? getCityByName(cleanName) : null;
    if (!matchedCity && Array.isArray(citiesData)) {
      matchedCity = citiesData.find(c => c && (c.id === leg.cityId || c.id === fallbackId)) || null;
    }
    const legId = leg.id || `leg-${idx}`;
    return {
      leg,
      legId,
      score: getLegDateScore(leg, idx),
      cityId: (matchedCity && matchedCity.id) ? matchedCity.id : fallbackId,
      cityName: (matchedCity && matchedCity.name) ? matchedCity.name : cleanName,
      displayLabel: cleanName,
      colour: leg.colour || '#0ea5e9'
    };
  });
  return baseEntries.sort((a, b) => a.score - b.score);
}

function setupDesktopCityNavScrollSpy(container) {
  if (typeof window === 'undefined' || !('IntersectionObserver' in window) || !container) return;
  const legSections = Array.from(container.querySelectorAll('.compact-desktop-leg.leg[id]'));
  if (legSections.length === 0) return;

  if (window.__desktopCityNavObserver && typeof window.__desktopCityNavObserver.disconnect === 'function') {
    window.__desktopCityNavObserver.disconnect();
  }

  const observer = new IntersectionObserver((entries) => {
    const isDesktop = typeof window !== 'undefined' && window.innerWidth >= 768;
    if (!isDesktop) return;
    const intersecting = entries.filter(e => e.isIntersecting).sort((a, b) => b.intersectionRatio - a.intersectionRatio);
    if (intersecting.length > 0) {
      const topEntry = intersecting[0];
      const legId = topEntry.target.id.replace(/^leg-/, '');
      if (legId && typeof updateCityNavActiveState === 'function') {
        updateCityNavActiveState(legId);
      }
    }
  }, {
    rootMargin: '-10% 0px -70% 0px',
    threshold: [0, 0.2, 0.5]
  });

  legSections.forEach(section => observer.observe(section));
  window.__desktopCityNavObserver = observer;
}

function buildCompactItineraryDesktop() {
  const container = document.getElementById('itinerary');
  if (!container) return;

  container.innerHTML = '';

  if (!appData || appData.length === 0) {
    container.innerHTML = `
      <div style="text-align: center; padding: 4rem 1.5rem; background: rgba(255,255,255,0.85); border-radius: 1.25rem; border: 1px dashed rgba(148, 163, 184, 0.4); margin: 2rem auto; max-width: 540px; box-shadow: 0 10px 30px rgba(0,0,0,0.05);">
        <div style="font-size: 3rem; margin-bottom: 0.5rem;">✈️</div>
        <h2 style="font-family: serif; color: #1e293b; margin-bottom: 0.5rem; font-size: 1.5rem; font-weight: 700;">No Trip Cities Yet</h2>
        <p style="color: #64748b; font-size: 0.95rem; margin-bottom: 1.5rem; line-height: 1.5;">Your itinerary is currently empty. Use the Trip Wizard to build a custom multi-city itinerary, or add your first city manually!</p>
        <div style="display: flex; gap: 0.75rem; justify-content: center; flex-wrap: wrap;">
          <button class="action-btn action-btn-primary" onclick="openCreateNewTripWizard()" style="padding: 0.6rem 1.2rem; font-weight: 600;">🧙‍♂️ Create New Trip Wizard</button>
          <button class="action-btn action-btn-secondary" onclick="openCityDialog()" style="padding: 0.6rem 1.2rem;">🌍 Manage Cities</button>
        </div>
      </div>
    `;
    return;
  }

  const journeysByJourneyId = getJourneysGroupedByJourneyId();
  const stack = document.createElement('div');
  stack.className = 'compact-desktop-stack';
  stack.innerHTML = appData.map((leg, legIndex) => `
    <section class="compact-desktop-leg leg" id="leg-${escapeHtmlText(leg.id || `compact-${legIndex}`)}">
      ${renderCompactLegCard(leg, legIndex, journeysByJourneyId)}
    </section>
  `).join('');

  container.appendChild(stack);
  setupCompactItineraryPagers(container);
  setupDesktopCityNavScrollSpy(container);
  if (typeof window !== 'undefined' && window.innerWidth >= 1024 && typeof buildDesktopSplitMap === 'function') {
    setTimeout(buildDesktopSplitMap, 60);
  }
}

// Parse "8 Jun" style dates to ISO for comparisons.
function normalizeDate(dateStr, year = (new Date().getFullYear())) {
  if (typeof normalizeTripDateValue === 'function') return normalizeTripDateValue(dateStr, year);
  if (!dateStr) return '';
  if (/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) return dateStr;

  const match = dateStr.match(/^(\d{1,2})\s+(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)$/);
  if (!match) return dateStr;

  const monthMap = {
    Jan: '01', Feb: '02', Mar: '03', Apr: '04', May: '05', Jun: '06',
    Jul: '07', Aug: '08', Sep: '09', Oct: '10', Nov: '11', Dec: '12'
  };
  const day = match[1].padStart(2, '0');
  const month = monthMap[match[2]];
  return `${year}-${month}-${day}`;
}

// Derive stay display rows for both full and compact itinerary builders.
function getStayDisplayForDay(dayDate, dayCity) {
  const staysData = Array.isArray(stays)
      ? stays
      : (typeof window !== 'undefined' && Array.isArray(window.stays) ? window.stays : []);

  if (!Array.isArray(staysData) || staysData.length === 0) return [];

  const normalizedDayDate = normalizeDate(dayDate);
  const matchedCity = typeof citiesData !== 'undefined'
      ? citiesData.find(c => c.name === dayCity)
      : null;
  const matchedCityId = matchedCity ? matchedCity.id : null;
  const result = [];

  staysData.forEach(stay => {
    if (!stay) return;
    if (matchedCityId && stay.cityId && stay.cityId !== matchedCityId) return;

    const checkInDate = normalizeDate(stay.checkIn) || '';
    const checkOutDate = normalizeDate(stay.checkOut) || '';

    if (normalizedDayDate === checkInDate) {
      result.push({
        type: 'checkin',
        stayId: stay.id,
        propertyName: stay.propertyName,
        location: stay.location || '',
        provider: stay.provider,
        status: stay.status,
        bookingRef: stay.bookingRef,
        cost: stay.totalCost,
        startTime: stay.checkInTime || '15:00',
        endTime: '',
        done: !!stay.done,
        notes: stay.notes || ''
      });
      return;
    }

    if (normalizedDayDate === checkOutDate) {
      result.push({
        type: 'checkout',
        stayId: stay.id,
        propertyName: stay.propertyName,
        location: stay.location || '',
        provider: stay.provider,
        status: stay.status,
        bookingRef: stay.bookingRef,
        cost: stay.totalCost,
        startTime: stay.checkOutTime || '11:00',
        endTime: '',
        done: !!stay.done,
        notes: stay.notes || ''
      });
      return;
    }

    if (normalizedDayDate > checkInDate && normalizedDayDate < checkOutDate) {
      result.push({
        type: 'staying',
        stayId: stay.id,
        propertyName: stay.propertyName,
        location: stay.location || '',
        provider: stay.provider,
        status: stay.status,
        bookingRef: null,
        cost: null,
        startTime: '',
        endTime: '',
        done: !!stay.done,
        notes: stay.notes || ''
      });
    }
  });

  return result;
}

function getInteriorStayDisplayForDay(dayDate, dayCity) {
  return getStayDisplayForDay(dayDate, dayCity).filter(stayInfo => stayInfo.type === 'staying');
}

function renderStayingHeadingNote(dayDate, dayCity, extraClass = '') {
  const interiorStays = getInteriorStayDisplayForDay(dayDate, dayCity);
  if (interiorStays.length === 0) return '';
  const stayNames = interiorStays
    .map(info => String(info.propertyName || 'Accommodation').trim())
    .filter(Boolean);
  if (stayNames.length === 0) return '';
  const label = stayNames.length === 1
    ? `Staying at ${stayNames[0]}`
    : `Staying at ${stayNames.join(', ')}`;
  return `<span class="day-stay-heading-note ${extraClass}">${escapeCompactText(label)}</span>`;
}

function formatTimelineTimeRange(startTime = '', endTime = '') {
  const start = String(startTime || '').trim();
  const end = String(endTime || '').trim();
  if (start && end) return `${start}-${end}`;
  return start || end || 'Anytime';
}

function getDailyTimelineItemSortValue(dayDate, startTime, fallbackOffset = 0) {
  const hasTime = !!String(startTime || '').trim();
  const fallback = Number.MAX_SAFE_INTEGER - 100000 + fallbackOffset;
  const score = getTimelineScore(dayDate, startTime || '', fallback);
  return hasTime ? score : fallback;
}

function buildDailyTimelineItems(leg, legIndex, day, dayIndex, journeysByJourneyIdMap) {
  const journeysByJourneyId = journeysByJourneyIdMap || getJourneysGroupedByJourneyId();
  const items = [];
  const dayDate = normalizeDate(day?.date || '');
  const dayJourneys = typeof getDayJourneys === 'function'
    ? getDayJourneys(day.date, day.from, day.to, leg.id)
    : [];

  dayJourneys.forEach((journey, journeyIndex) => {
    const gid = journey.journeyId || journey.id;
    const segments = (gid && journeysByJourneyId.get(gid)) || [journey];
    const orderedSegments = segments.length > 0 ? segments : [journey];
    orderedSegments.forEach((segment, segmentIndex) => {
      const depDate = normalizeDate(segment.departureDate || segment.dayDate || journey.departureDate || journey.dayDate || '');
      const arrDate = normalizeDate(segment.arrivalDate || depDate || journey.arrivalDate || '');
      const depTime = segment.departureTime || journey.departureTime || '';
      const arrTime = segment.arrivalTime || journey.arrivalTime || '';
      const isDepartureDay = depDate && depDate === dayDate;
      const isArrivalDay = arrDate && arrDate === dayDate;
      if (!isDepartureDay && !isArrivalDay) return;

      const fromLoc = segment.fromLocation || journey.fromLocation || '';
      const toLoc = segment.toLocation || journey.toLocation || '';
      const route = [fromLoc, toLoc].filter(Boolean).join(' -> ');
      const isSameDaySegment = isDepartureDay && isArrivalDay && depDate === arrDate;
      let crossDateNote = '';
      if (arrDate && depDate && arrDate !== depDate) {
        if (isDepartureDay) crossDateNote = `Arrives ${typeof formatTripDateForDisplay === 'function' ? formatTripDateForDisplay(arrDate) : arrDate}`;
        else if (isArrivalDay) crossDateNote = `Departed ${typeof formatTripDateForDisplay === 'function' ? formatTripDateForDisplay(depDate) : depDate}`;
      }
      
      const transportTypeLabel = isSameDaySegment ? 'Transport' : (isDepartureDay ? 'Depart' : 'Arrive');

      const tzBadge = typeof formatTimezoneDeltaBadge === 'function'
        ? formatTimezoneDeltaBadge(fromLoc, toLoc, depDate)
        : '';
      const metaParts = [journey.provider, journey.routeCode, journey.bookingReference ? `Ref ${journey.bookingReference}` : '', crossDateNote, tzBadge].filter(Boolean);

      items.push({
        type: 'transport',
        transportType: segment.transportType || journey.transportType || '',
        typeLabel: transportTypeLabel,
        icon: getTransportIcon(segment.transportType || journey.transportType),
        title: journey.journeyName || route || 'Transport',
        meta: metaParts.join(' · '),
        subLocations: formatJourneySubLocationText([segment]),
        cost: getJourneyDisplayCost(journey, journeysByJourneyId),
        status: journey.status || segment.status || 'planned',
        startTime: isDepartureDay ? depTime : arrTime,
        endTime: isSameDaySegment ? arrTime : '',
        sortValue: getDailyTimelineItemSortValue(dayDate, (isDepartureDay ? depTime : arrTime), journeyIndex * 10 + segmentIndex),
        actionHtml: '',
        journeyId: journey.journeyId || journey.id,
        done: !!journey.done,
        notes: segment.notes || journey.notes || '',
        provider: journey.provider || '',
        routeCode: segment.routeCode || journey.routeCode || '',
        bookingRef: journey.bookingReference || '',
        crossDateNote: crossDateNote || '',
        attachments: segment.attachments || journey.attachments || [],
        alerts: segment.alerts || journey.alerts || []
      });
      const currentLegCity = (typeof cleanCityNavLabel === 'function' ? cleanCityNavLabel(leg.label) : (leg.label || '')).toLowerCase();
      const isArrivalToCurrent = toLoc && currentLegCity && toLoc.toLowerCase() === currentLegCity;
      const isDepartureFromCurrent = fromLoc && currentLegCity && fromLoc.toLowerCase() === currentLegCity;

      // Helpers for dynamic transport-type specific arrival/departure emojis
      const getArrivalIcon = (type) => {
        const t = String(type || '').toLowerCase();
        if (t === 'train') return '🚉';
        if (t === 'bus') return '🚏';
        if (t === 'ferry') return '⚓';
        if (t === 'car') return '🅿️';
        if (t === 'walk' || t === 'bike') return '🏁';
        return '🛬';
      };

      const getDepartureIcon = (type) => {
        const t = String(type || '').toLowerCase();
        if (t === 'train') return '🚆';
        if (t === 'bus') return '🚌';
        if (t === 'ferry') return '⛴️';
        if (t === 'car') return '🚗';
        if (t === 'walk') return '🚶';
        if (t === 'bike') return '🚲';
        return '🛫';
      };

      // If it's an arrival to the city from another city, add the start line
      if (isArrivalDay && fromLoc && toLoc && fromLoc.toLowerCase() !== toLoc.toLowerCase() && isArrivalToCurrent && !items.some(i => i.type === 'arrivalBlock')) {
        const transType = segment.transportType || journey.transportType || 'Transport';
        const transTypeCapitalized = transType.charAt(0).toUpperCase() + transType.slice(1);
        items.push({
          type: 'arrivalBlock',
          typeLabel: 'Arrival',
          icon: getArrivalIcon(transType),
          title: `Arrived in ${toLoc} - ${transTypeCapitalized} from ${fromLoc}`,
          startTime: arrTime,
          sortValue: getDailyTimelineItemSortValue(dayDate, arrTime, 99999)
        });
      }
      
      // If it's a departure from the city to another city, add the cutoff line
      if (isDepartureDay && fromLoc && toLoc && fromLoc.toLowerCase() !== toLoc.toLowerCase() && isDepartureFromCurrent && !items.some(i => i.type === 'departureBlock')) {
        const transType = segment.transportType || journey.transportType || 'Transport';
        const transTypeCapitalized = transType.charAt(0).toUpperCase() + transType.slice(1);
        items.push({
          type: 'departureBlock',
          typeLabel: 'Departure',
          icon: getDepartureIcon(transType),
          title: `Departed ${fromLoc} - ${transTypeCapitalized} to ${toLoc}`,
          startTime: depTime,
          sortValue: getDailyTimelineItemSortValue(dayDate, depTime, -99999)
        });
      }
    });
  });

  getStayDisplayForDay(day.date, day.to).filter(stayInfo => stayInfo.type !== 'staying').forEach((stayInfo, stayIndex) => {
    const label = stayInfo.type === 'checkin' ? 'Check-in' : stayInfo.type === 'checkout' ? 'Check-out' : 'Staying';
    const icon = stayInfo.type === 'checkout' ? '🚪' : '🏨';
    items.push({
      type: 'stay',
      typeLabel: label,
      icon,
      title: `${label}: ${stayInfo.propertyName || 'Accommodation'}`,
      meta: [stayInfo.provider, stayInfo.bookingRef ? `Ref ${stayInfo.bookingRef}` : ''].filter(Boolean).join(' · '),
      subLocations: stayInfo.location ? (() => {
        let loc = stayInfo.location;
        const cleanCity = String(day.to).trim();
        if (cleanCity && !loc.toLowerCase().includes(cleanCity.toLowerCase())) {
          loc = `${loc} (${cleanCity})`;
        }
        return `Location: ${loc}`;
      })() : '',
      cost: stayInfo.cost,
      status: stayInfo.status || '',
      startTime: stayInfo.startTime || '',
      endTime: stayInfo.endTime || '',
      sortValue: getDailyTimelineItemSortValue(dayDate, stayInfo.startTime, 2000 + stayIndex),
      stayId: stayInfo.stayId,
      done: !!stayInfo.done,
      notes: stayInfo.notes || '',
      provider: stayInfo.provider || '',
      bookingRef: stayInfo.bookingRef || '',
      cityName: String(day.to).trim(),
      attachments: stayInfo.attachments || (typeof stays !== 'undefined' && stays.find(s => s.id === stayInfo.stayId)?.attachments) || []
    });
  });

  if (Array.isArray(leg.suggestedActivities) && leg.suggestedActivities.length > 0) {
    if (!Array.isArray(day.activityItems)) day.activityItems = [];
    leg.suggestedActivities.forEach(act => {
      if (!act || typeof act !== 'object') return;
      const actDate = normalizeDate(act.assignedDate || act.startDate || '');
      const matchesDay = (actDate && dayDate && actDate === dayDate) || (!actDate && act.assignedDayIdx === dayIndex);
      if (!matchesDay) return;
      const actTitle = String(act.title || act.name || '').trim();
      if (!actTitle) return;
      const exists = day.activityItems.some(it =>
        it && ((act.id && it.activityId === act.id) || String(it.text || it.title || '').trim().toLowerCase() === actTitle.toLowerCase())
      );
      if (!exists) {
        day.activityItems = day.activityItems.filter(it => {
          const t = String(it?.text || it?.title || '').trim();
          return !(/^[-—]$/.test(t) || t === 'Explore local area' || t === 'Add item...' || t === 'New item...');
        });
        const clockMatch = String(act.startTime || act.estTime || act.time || '').trim().match(/^([01]?\d|2[0-3]):([0-5]\d)$/);
        day.activityItems.push({
          text: actTitle,
          time: act.estTime || act.time || '1 hr',
          cost: act.estCost || act.cost || '0',
          done: Boolean(act.done),
          category: act.category || 'sight',
          notes: act.notes || '',
          location: act.location || '',
          status: act.status || '',
          bookingRef: act.bookingRef || '',
          externalLink: act.externalLink || act.audioRef || act.audioUrl || '',
          cityId: act.cityId || leg.cityId || '',
          activityId: act.id,
          startDate: dayDate || act.startDate || '',
          startTime: act.startTime || (clockMatch ? `${clockMatch[1].padStart(2, '0')}:${clockMatch[2]}` : ''),
          endDate: dayDate || act.endDate || '',
          endTime: act.endTime || ''
        });
      }
    });
  }

  (day.activityItems || []).forEach((item, itemIndex) => {
    const rawItemText = item.text || item.title || item.name || '';
    const matched = typeof findAssignedSuggestedActivity === 'function'
      ? findAssignedSuggestedActivity(legIndex, dayIndex, rawItemText, item.activityId)
      : null;
    const emoji = getActivityItemEmoji(item, legIndex, dayIndex, '📌', matched);
    let locationVal = item.location || '';
    if (!locationVal && matched && matched.location) {
      locationVal = matched.location;
    }
    const split = getActivityDisplayTitle(rawItemText || (matched && matched.title) || '');
    if (!locationVal) {
      locationVal = split.location;
    }
    const activityLoc = locationVal ? (() => {
      let loc = locationVal;
      const cleanCity = String((typeof cleanCityNavLabel === 'function' ? cleanCityNavLabel(leg.label || '') : '') || day.to || day.from || '').trim();
      if (cleanCity && !loc.toLowerCase().includes(cleanCity.toLowerCase())) {
        loc = `${loc} (${cleanCity})`;
      }
      return `Location: ${loc}`;
    })() : '';

    let notes = item.notes || '';
    if (!notes && matched && matched.notes) {
      notes = matched.notes;
    }

    const clockTimeMatch = String(item.time || '').trim().match(/^([01]?\d|2[0-3]):([0-5]\d)$/);
    const resolvedStartTime = item.startTime || (matched && matched.startTime) || (clockTimeMatch ? `${clockTimeMatch[1].padStart(2, '0')}:${clockTimeMatch[2]}` : '');
    const resolvedEndTime = item.endTime || (matched && matched.endTime) || '';

    items.push({
      type: 'activity',
      typeLabel: 'Activity',
      icon: emoji,
      title: split.title || 'Activity',
      subLocations: activityLoc,
      meta: [item.time || ''].filter(Boolean).join(' · '),
      cost: item.cost,
      notes: notes,
      done: !!item.done,
      startTime: resolvedStartTime,
      endTime: resolvedEndTime,
      legIndex,
      dayIndex,
      itemIndex,
      sortValue: getDailyTimelineItemSortValue(dayDate, resolvedStartTime, 4000 + itemIndex),
      actionHtml: '',
      status: item.status || '',
      bookingRef: item.bookingRef || '',
      externalLink: item.externalLink || item.audioRef || item.audioUrl || '',
      time: item.time || '',
      cityName: String((typeof cleanCityNavLabel === 'function' ? cleanCityNavLabel(leg.label || '') : '') || day.to || day.from || '').trim(),
      attachments: item.attachments || (matched && matched.attachments) || []
    });
  });

  // If it is the final departure day but no journey created a departure block, create a generic one
  const isFinalDepartureDay = dayIndex === leg.days.length - 1 && day.from && day.to && day.from !== day.to;
  const legCity = (typeof cleanCityNavLabel === 'function' ? cleanCityNavLabel(leg.label) : (leg.label || '')).toLowerCase();
  const isDepartureFromCurrent2 = day.from && legCity && day.from.toLowerCase() === legCity;
  if (isFinalDepartureDay && isDepartureFromCurrent2 && !items.some(i => i.type === 'departureBlock')) {
    items.push({
      type: 'departureBlock',
      typeLabel: 'Departure',
      icon: '🛫',
      title: `Departed ${day.from} to ${day.to}`,
      startTime: '23:59', // Put it at the very end
      sortValue: getDailyTimelineItemSortValue(dayDate, '23:59', 99999)
    });
  }

  // Smart Reminders
  const showReminders = typeof window !== 'undefined' && window.showTimelineReminders !== false;
  if (showReminders && typeof isReminderDismissed === 'function') {
    // 1. Trip Commencement (Day 1)
    const isFirstDayOfTrip = legIndex === 0 && dayIndex === 0;
    const tripStartKey = `reminder-tripStart-${dayDate}`;
    if (isFirstDayOfTrip && !isReminderDismissed(tripStartKey)) {
      items.push({
        type: 'smartReminder',
        reminderType: 'tripStart',
        reminderKey: tripStartKey,
        icon: '🧳',
        title: 'Trip starts today! Double-check packing checklist & essential travel docs',
        actionText: 'Packing Checklist',
        actionTab: 'packing',
        startTime: '06:00',
        sortValue: getDailyTimelineItemSortValue(dayDate, '06:00', -100)
      });
    }

    // 2. Flight Departures
    const hasFlightDeparture = dayJourneys.some(journey => {
      const gid = journey.journeyId || journey.id;
      const segments = (gid && journeysByJourneyId.get(gid)) || [journey];
      return segments.some(segment => {
        const depDate = normalizeDate(segment.departureDate || segment.dayDate || journey.departureDate || journey.dayDate || '');
        const isDepartureDay = depDate && depDate === dayDate;
        const type = String(segment.transportType || journey.transportType || '').toLowerCase();
        const blob = [journey.provider, journey.journeyName, journey.notes, segment.fromLocation, segment.toLocation].filter(Boolean).join(' ').toLowerCase();
        const isFlightType = type === 'flight' || type === 'plane' || /(flight|air|airline|airport|terminal|depart|arrive|eva|qantas|jetstar|emirates|lufthansa|scoot|thai airways)/i.test(blob);
        return isDepartureDay && isFlightType;
      });
    });
    const flightKey = `reminder-flight-${dayDate}`;
    if (hasFlightDeparture && !isReminderDismissed(flightKey)) {
      let flightDepTime = '07:00';
      dayJourneys.forEach(journey => {
        const depTime = journey.departureTime || '';
        if (depTime && depTime < flightDepTime) flightDepTime = depTime;
      });
      items.push({
        type: 'smartReminder',
        reminderType: 'flight',
        reminderKey: flightKey,
        icon: '🛂',
        title: 'Flight departure: Ensure passports/visas are packed and arrive 3h prior to international flights',
        actionText: 'Flight & Passports',
        actionTab: 'packing',
        startTime: flightDepTime,
        sortValue: getDailyTimelineItemSortValue(dayDate, flightDepTime, -50)
      });
    }

    // 3. Stay Checkout
    const stayDisplays = getStayDisplayForDay(day.date, day.to);
    const hasStayCheckout = stayDisplays.some(s => s.type === 'checkout');
    const checkoutKey = `reminder-checkout-${dayDate}`;
    if (hasStayCheckout && !isReminderDismissed(checkoutKey)) {
      const checkoutInfo = stayDisplays.find(s => s.type === 'checkout');
      const checkoutTime = checkoutInfo?.startTime || '10:00';
      items.push({
        type: 'smartReminder',
        reminderType: 'checkout',
        reminderKey: checkoutKey,
        icon: '🏨',
        title: 'Hotel Check-out: Verify checkout deadline and luggage storage options',
        actionText: 'View Stays',
        actionTab: 'accom',
        startTime: checkoutTime,
        sortValue: getDailyTimelineItemSortValue(dayDate, checkoutTime, -20)
      });
    }

    // 4. Destination Arrival
    const hasArrival = items.some(i => i.type === 'arrivalBlock') || (day.from && day.to && day.from.toLowerCase() !== day.to.toLowerCase() && dayIndex > 0);
    const arrivalKey = `reminder-arrival-${dayDate}`;
    if (hasArrival && !isReminderDismissed(arrivalKey)) {
      const arrivalItem = items.find(i => i.type === 'arrivalBlock');
      const arrivalTime = arrivalItem?.startTime || '12:00';
      items.push({
        type: 'smartReminder',
        reminderType: 'arrival',
        reminderKey: arrivalKey,
        icon: '🚇',
        title: 'Arriving in destination: Access offline maps and local transit passes',
        actionText: 'Offline Maps',
        actionTab: 'map',
        startTime: arrivalTime,
        sortValue: getDailyTimelineItemSortValue(dayDate, arrivalTime, +15)
      });
    }
  }

  return items.sort((a, b) => {
    if (a.sortValue !== b.sortValue) return a.sortValue - b.sortValue;
    return String(a.title || '').localeCompare(String(b.title || ''));
  });
}

function getDailyTimelineBuckets(items) {
  return {
    scheduled: items.filter(item => String(item.startTime || item.endTime || '').trim()),
    anytime: items.filter(item => !String(item.startTime || item.endTime || '').trim())
  };
}

function getTimelineMapLocationValues(subLocations) {
  return String(subLocations || '')
    .split(' | ')
    .map(part => {
      const cleanPart = part.trim();
      const colonIndex = cleanPart.indexOf(':');
      return (colonIndex >= 0 ? cleanPart.slice(colonIndex + 1) : cleanPart).trim();
    })
    .filter(Boolean);
}

function getTimelineTransportMapLocationValues(item) {
  const values = getTimelineMapLocationValues(item.subLocations);
  if (values.length <= 1) return values;
  const typeLabel = String(item.typeLabel || '').toLowerCase();
  if (typeLabel === 'arrive') return [values[values.length - 1]];
  if (typeLabel === 'depart') return [values[0]];
  return values;
}

function cleanTimelineMapTitle(title) {
  return String(title || '')
    .replace(/^(check-in|check-out|staying|transport|activity|depart|arrive):\s*/i, '')
    .trim();
}

function getTimelineMapCityContext(cityName) {
  const city = String(cityName || '').trim();
  if (!city || /(→|->|\bvia\b)/i.test(city)) return { city: '', country: '' };
  const cityObj = typeof getCityByName === 'function' ? getCityByName(city) : null;
  const country = String(cityObj?.country || (cityObj?.countryCode && typeof getCountryName === 'function' ? getCountryName(cityObj.countryCode) : '')).trim();
  return { city, country };
}

function getTimelineMapFallback(item) {
  const title = typeof stripCompactLeadingEmoji === 'function'
    ? stripCompactLeadingEmoji(cleanTimelineMapTitle(item.title))
    : cleanTimelineMapTitle(item.title);
  const { city, country } = getTimelineMapCityContext(item.cityName);
  if (!title || /^(transport|activity|accommodation)$/i.test(title)) return city;
  const parts = [title];
  if (city && !title.toLowerCase().includes(city.toLowerCase())) parts.push(city);
  if (country && !parts.join(' ').toLowerCase().includes(country.toLowerCase())) parts.push(country);
  if (parts.length > 1) return parts.join(', ');
  return title;
}

function addTimelineMapStop(stops, value) {
  const cleanValue = String(value || '').trim();
  if (!cleanValue) return;
  const last = stops[stops.length - 1];
  if (last && last.toLowerCase() === cleanValue.toLowerCase()) return;
  stops.push(cleanValue);
}

function getTimelineStayAnchorStop(day, anchorType) {
  if (typeof getStayDisplayForDay !== 'function') return '';
  const cleanCity = String(day?.to || day?.from || '').replace(/^[\u{1F1E6}-\u{1F1FF}]{2}|^[📍🗺️✈️🏨🏠\s]+/u, '').replace(/\s*\(\d+\)$/, '').trim();
  const staysForDay = getStayDisplayForDay(day?.date, cleanCity) || getStayDisplayForDay(day?.date, day?.to);
  if (!Array.isArray(staysForDay) || staysForDay.length === 0) {
    if (Array.isArray(day?.accomItems)) {
      const ai = day.accomItems.find(item => item && item.text && item.text !== '—' && !item.text.startsWith('Add accom'));
      if (ai) return ai.location ? `${ai.location} (${cleanCity})` : ai.text;
    }
    return '';
  }
  const desiredTypes = anchorType === 'start' ? ['staying', 'checkout'] : ['checkin', 'staying'];
  let stay = staysForDay.find(info => desiredTypes.includes(info.type));
  if (!stay && anchorType === 'start') {
    stay = staysForDay.find(info => info.type === 'checkin');
  }
  if (!stay) return '';
  if (stay.location) {
    let loc = stay.location;
    if (cleanCity && !loc.toLowerCase().includes(cleanCity.toLowerCase())) {
      loc = `${loc} (${cleanCity})`;
    }
    return loc;
  }
  return stay.propertyName || '';
}

function getTimelineBoundaryTransportStop(items, boundaryType) {
  const boundary = (items || []).find(item => item.type === (boundaryType === 'arrival' ? 'arrivalBlock' : 'departureBlock'));
  if (!boundary) return '';
  const candidates = (items || []).filter(item => item.type === 'transport');
  const matching = candidates.find(item => item.startTime === boundary.startTime) || candidates[0];
  const locations = getTimelineMapLocationValues(matching?.subLocations);
  if (locations.length === 0) return '';
  return boundaryType === 'arrival' ? locations[locations.length - 1] : locations[0];
}

function getDailyTimelineMapRouteFromItems(items, day = null) {
  const stops = [];
  const arrivalStop = getTimelineBoundaryTransportStop(items, 'arrival');
  const departureStop = getTimelineBoundaryTransportStop(items, 'departure');
  const departureTime = (items || []).find(candidate => candidate.type === 'departureBlock')?.startTime;

  addTimelineMapStop(stops, arrivalStop || getTimelineStayAnchorStop(day, 'start'));

  (items || [])
    .filter(item => ['activity', 'transport', 'stay'].includes(item.type))
    .filter(item => !item.timelineShade)
    .filter(item => !(item.type === 'transport' && departureStop && item.startTime === departureTime))
    .forEach(item => {
      const locations = item.type === 'transport'
        ? getTimelineTransportMapLocationValues(item)
        : getTimelineMapLocationValues(item.subLocations);
      if (locations.length) {
        locations.forEach(location => addTimelineMapStop(stops, location));
      } else if (item.type === 'activity' || item.type === 'stay') {
        addTimelineMapStop(stops, getTimelineMapFallback(item));
      }
    });

  addTimelineMapStop(stops, departureStop || getTimelineStayAnchorStop(day, 'end'));

  if (stops.length < 2) return { stops, url: '' };
  const safeEncodeStop = (stop) => {
    try {
      return encodeURIComponent(stop);
    } catch (e) {
      try {
        const wellFormed = typeof String.prototype.toWellFormed === 'function'
          ? String(stop).toWellFormed()
          : String(stop).replace(/[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/g, '');
        return encodeURIComponent(wellFormed);
      } catch (e2) {
        return encodeURIComponent(String(stop).replace(/[\uD800-\uDFFF]/g, ''));
      }
    }
  };

  return {
    stops,
    url: `https://www.google.com/maps/dir/${stops.map(safeEncodeStop).join('/')}/`
  };
}

function getDailyTimelineMapRoute(legIndex, dayIndex) {
  const leg = appData?.[Number(legIndex)];
  const day = leg?.days?.[Number(dayIndex)];
  if (!leg || !day) return { stops: [], url: '' };
  const items = applyTimelineTravelShading(buildDailyTimelineItems(leg, Number(legIndex), day, Number(dayIndex)));
  return getDailyTimelineMapRouteFromItems(items, day);
}

function openDailyTimelineInMaps(legIndex, dayIndex) {
  const route = getDailyTimelineMapRoute(legIndex, dayIndex);
  if (!route.url) return;
  window.open(route.url, '_blank');
}

function renderDailyTimelineMapAction(legIndex, dayIndex, items) {
  const leg = appData?.[Number(legIndex)];
  const day = leg?.days?.[Number(dayIndex)];
  const route = getDailyTimelineMapRouteFromItems(items, day);
  if (!route.url) return '';
  return `
    <button type="button" class="timeline-map-action" onclick="event.stopPropagation(); openDailyTimelineInMaps(${legIndex}, ${dayIndex})" title="${escapeCompactText(route.stops.join(' -> '))}">
      <span class="location-map-icon">&#x1F5FA;&#xFE0F;</span>
      <span><span class="hidden sm:inline">View day in Maps</span><span class="sm:hidden">Maps</span></span>
      <small>${route.stops.length} stops</small>
    </button>
  `;
}

function applyTimelineTravelShading(items) {
  const arrival = items.find(item => item.type === 'arrivalBlock');
  const departure = items.find(item => item.type === 'departureBlock');
  return items.map(item => {
    if (item.type === 'arrivalBlock' || item.type === 'departureBlock' || item.type === 'smartReminder') return item;
    const shaded = { ...item };
    const hasTime = !!(item.startTime || '').trim();
    if (hasTime && arrival && item.sortValue < arrival.sortValue) {
      shaded.timelineShade = 'before-arrival';
    } else if (hasTime && departure && item.sortValue > departure.sortValue) {
      shaded.timelineShade = 'after-departure';
    }
    return shaded;
  });
}

function toggleTimelineConnectorDetails(connectorId) {
  if (!connectorId) return;
  const el = document.getElementById(connectorId);
  if (!el) return;
  el.classList.toggle('hidden');
}
window.toggleTimelineConnectorDetails = toggleTimelineConnectorDetails;

function renderDailyTimelineConnectorRow(itemA, itemB, compact = false) {
  if (!itemA || !itemB) return '';
  if (itemA.type !== 'transport' || itemB.type !== 'transport') return '';
  const bufferInfo = typeof calculateLayoverBuffer === 'function'
    ? calculateLayoverBuffer(itemA, itemB)
    : null;
  if (!bufferInfo) return '';

  const levelClass = bufferInfo.level === 'alert'
    ? 'is-warning-alert'
    : (bufferInfo.level === 'advisory' ? 'is-warning-advisory' : 'is-normal');

  const connectorId = `conn_${Math.random().toString(36).substring(2, 10)}`;
  const hasDetails = Boolean(bufferInfo.carrier || bufferInfo.routeCode || bufferInfo.terminalPlatform || bufferInfo.notes);

  const detailsHtml = hasDetails ? `
    <div id="${connectorId}" class="timeline-connector-details hidden" onclick="event.stopPropagation();">
      <div class="connector-detail-grid">
        ${bufferInfo.carrier ? `<div><span class="connector-detail-label">Carrier:</span> <span class="connector-detail-val">${escapeCompactText(bufferInfo.carrier)}</span></div>` : ''}
        ${bufferInfo.routeCode ? `<div><span class="connector-detail-label">Flight/Train Code:</span> <span class="connector-detail-val">${escapeCompactText(bufferInfo.routeCode)}</span></div>` : ''}
        ${bufferInfo.terminalPlatform ? `<div><span class="connector-detail-label">Terminal / Platform:</span> <span class="connector-detail-val">${escapeCompactText(bufferInfo.terminalPlatform)}</span></div>` : ''}
        ${bufferInfo.notes ? `<div class="span-2"><span class="connector-detail-label">Notes:</span> <span class="connector-detail-val">${escapeCompactText(bufferInfo.notes)}</span></div>` : ''}
      </div>
    </div>
  ` : '';

  return `
    <div class="daily-timeline-connector ${levelClass} ${compact ? 'daily-timeline-connector-compact' : ''}">
      <div class="timeline-connector-line"></div>
      <div class="timeline-connector-badge-wrap">
        <button type="button" class="timeline-connector-badge ${levelClass}" onclick="event.stopPropagation(); toggleTimelineConnectorDetails('${connectorId}')" title="${escapeCompactText(bufferInfo.warningText)}">
          <span class="connector-mode-icon">${bufferInfo.modeIcon}</span>
          <span class="connector-badge-text">${escapeCompactText(bufferInfo.badgeText)}</span>
          ${hasDetails ? '<span class="connector-chevron">▾</span>' : ''}
        </button>
      </div>
      ${detailsHtml}
    </div>
  `;
}
window.renderDailyTimelineConnectorRow = renderDailyTimelineConnectorRow;

function renderDailyTimelineRow(item, compact = false) {
  if (item.type === 'smartReminder') {
    const timeStr = `<span class="daily-timeline-time daily-timeline-reminder-time">${escapeCompactText(item.startTime || 'Tip')}</span>`;
    return `
      <div class="daily-timeline-item daily-timeline-smart-reminder daily-timeline-reminder-${escapeCompactText(item.reminderType || 'general')}">
        ${timeStr}
        <div class="daily-timeline-marker daily-timeline-reminder-marker"><span>${item.icon || '💡'}</span></div>
        <div class="daily-timeline-content daily-timeline-reminder-content flex flex-col gap-1.5">
          <div class="daily-timeline-reminder-header flex items-start justify-between gap-2.5 w-full">
            <div class="daily-timeline-reminder-title font-semibold text-slate-800 dark:text-slate-100 text-xs sm:text-sm leading-snug flex-1 min-w-0">
              ${escapeCompactText(item.title)}
            </div>
            <button type="button" class="daily-timeline-reminder-dismiss-btn shrink-0" onclick="event.stopPropagation(); dismissTimelineReminder('${escapeCompactText(item.reminderKey)}');" title="Dismiss reminder" aria-label="Dismiss reminder">&times;</button>
          </div>
          ${item.actionTab ? `
            <div class="daily-timeline-reminder-actions flex items-center gap-2 pt-0.5">
              <button type="button" class="daily-timeline-reminder-action-btn" onclick="event.stopPropagation(); switchTab('${escapeCompactText(item.actionTab)}');">${escapeCompactText(item.actionText || 'View')}</button>
            </div>
          ` : ''}
        </div>
      </div>
    `;
  }
  if (item.type === 'arrivalBlock') {
    const timeStr = `<span class="daily-timeline-boundary-time">${escapeCompactText(item.startTime || '--:--')}</span>`;
    return `
      <div class="daily-timeline-boundary daily-timeline-arrival-block">
        ${timeStr}
        <div class="daily-timeline-boundary-marker"><span>${item.icon || '🛬'}</span></div>
        <div class="daily-timeline-boundary-copy">
          <span class="daily-timeline-boundary-title">Arrive: ${escapeCompactText(item.title)}</span>
          <span class="daily-timeline-boundary-subtitle">Earlier rows are before you arrive here</span>
        </div>
      </div>
    `;
  }
  if (item.type === 'departureBlock') {
    const timeStr = `<span class="daily-timeline-boundary-time">${escapeCompactText(item.startTime || '--:--')}</span>`;
    return `
      <div class="daily-timeline-boundary daily-timeline-departure-block">
        ${timeStr}
        <div class="daily-timeline-boundary-marker"><span>${item.icon || '🛫'}</span></div>
        <div class="daily-timeline-boundary-copy">
          <span class="daily-timeline-boundary-title">Depart: ${escapeCompactText(item.title)}</span>
          <span class="daily-timeline-boundary-subtitle">Later rows are after you leave here</span>
        </div>
      </div>
    `;
  }
  const isTimeClickable = isEditMode && (item.type === 'activity' || item.type === 'transport' || item.type === 'stay');
  const timeClass = "daily-timeline-time" + (isTimeClickable ? " is-clickable" : "");
  
  let onClickAction = '';
  if (isTimeClickable) {
    if (item.type === 'activity') {
      onClickAction = ` role="button" tabindex="0" onclick="event.stopPropagation(); openDayItemScheduleDialog(${item.legIndex}, ${item.dayIndex}, 'activityItems', ${item.itemIndex})"`;
    } else if (item.type === 'stay') {
      onClickAction = ` role="button" tabindex="0" onclick="event.stopPropagation(); openEditStayModal('${item.stayId}')"`;
    } else if (item.type === 'transport') {
      onClickAction = ` role="button" tabindex="0" onclick="event.stopPropagation(); editJourney('${item.journeyId}')"`;
    }
  }

  const timeOnClick = onClickAction;
  const markerClass = "daily-timeline-marker" + (isTimeClickable ? " is-clickable" : "");
  const markerOnClick = onClickAction;

  let checkboxHtml = '';
  if (item.type === 'activity') {
    checkboxHtml = `<label class="daily-timeline-checkbox-wrapper" onclick="event.stopPropagation();"><input type="checkbox" class="daily-timeline-checkbox activity-checkbox" ${item.done ? 'checked' : ''} onchange="toggleActivityCompleted(event, ${item.legIndex}, ${item.dayIndex}, ${item.itemIndex})"></label>`;
  } else if (item.type === 'transport') {
    checkboxHtml = `<label class="daily-timeline-checkbox-wrapper" onclick="event.stopPropagation();"><input type="checkbox" class="daily-timeline-checkbox transport-checkbox" ${item.done ? 'checked' : ''} onchange="toggleJourneyCompleted(event, '${item.journeyId}')"></label>`;
  } else if (item.type === 'stay' || item.type === 'checkin' || item.type === 'checkout' || item.type === 'staying') {
    checkboxHtml = `<label class="daily-timeline-checkbox-wrapper" onclick="event.stopPropagation();"><input type="checkbox" class="daily-timeline-checkbox stay-checkbox" ${item.done ? 'checked' : ''} onchange="toggleStayCompleted(event, '${item.stayId}')"></label>`;
  }


  let badgeHtml = '';
  let activityMetaHtml = '';
  if (item.type === 'activity') {
    const parts = [];
    
    // Dual timezone conversion if enabled and start time exists
    if (typeof isDualTimeEnabled === 'function' && isDualTimeEnabled() && item.startTime) {
      const localCity = item.cityName || (leg && leg.label) || '';
      const homeTimeStr = typeof convertLocalToHomeTime === 'function' ? convertLocalToHomeTime(item.startTime, item.dateStr || '', localCity) : '';
      if (homeTimeStr) {
        parts.push(`<span class="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-semibold border bg-indigo-50 dark:bg-indigo-950/40 text-indigo-700 dark:text-indigo-300 border-indigo-200 dark:border-indigo-800" title="Home Timezone Time">🏠 ${escapeCompactText(homeTimeStr)}</span>`);
      }
    }

    // 1. duration (skip if item.time is identical to startTime clock value)
    const timeTrim = String(item.time || '').trim();
    const startTrim = String(item.startTime || '').trim();
    const isDuplicateClockTime = timeTrim && (timeTrim === startTrim || `0${timeTrim}` === startTrim);
    if (timeTrim && !isDuplicateClockTime) {
      parts.push(`<span class="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-medium border bg-slate-50 dark:bg-slate-800/60 text-slate-500 dark:text-slate-400 border-slate-200/50 dark:border-slate-700/50">⏱️ ${escapeCompactText(item.time)}</span>`);
    }
    
    // 2. cost
    if (item.cost && parseFloat(item.cost) > 0) {
      parts.push(`<span class="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-medium border bg-emerald-50/50 dark:bg-emerald-950/20 text-emerald-600 dark:text-emerald-400 border-emerald-100/50 dark:border-emerald-900/30 font-mono">${formatCurrency(item.cost)}</span>`);
    }
    
    // 3. status
    const clickHandler = isEditMode ? `event.stopPropagation(); toggleActivityStatus(event, ${item.legIndex}, ${item.dayIndex}, ${item.itemIndex});` : '';
    const badge = getActivityStatusBadgeHtml(item.status, clickHandler);
    if (badge) {
      parts.push(badge);
    }
    
    // 4. booking reference
    if (item.bookingRef) {
      parts.push(`<span class="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-medium border bg-blue-50/50 dark:bg-blue-950/20 text-blue-600 dark:text-blue-400 border-blue-100/50 dark:border-blue-900/30 font-mono">Ref: ${escapeCompactText(item.bookingRef)}</span>`);
    }

    const audioMeta = renderActivityAudioTourMeta(item);
    if (audioMeta) {
      parts.push(audioMeta);
    }

    // 5. location chip
    if (item.subLocations) {
      const cleanLoc = String(item.subLocations).replace(/^Location:\s*/i, '').trim();
      if (cleanLoc) {
        let sophisticatedLoc = cleanLoc;
        let matchCity = item.cityName || '';
        if (!matchCity) {
          const parenMatch = cleanLoc.match(/\(([^)]+)\)/);
          if (parenMatch) matchCity = parenMatch[1].trim();
        }
        if (matchCity) {
          const cityObj = typeof getCityByName === 'function' ? getCityByName(matchCity) : null;
          const countryName = cityObj && cityObj.country ? cityObj.country : '';
          if (countryName && !cleanLoc.toLowerCase().includes(countryName.toLowerCase())) {
            sophisticatedLoc = `${cleanLoc}, ${countryName}`;
          }
        }
        parts.push(`<span class="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-medium border bg-slate-50 dark:bg-slate-800/60 text-slate-500 dark:text-slate-400 border-slate-200/50 dark:border-slate-700/50">📍 <a href="${getMapSearchUrl(sophisticatedLoc)}" target="_blank" rel="noopener noreferrer" class="hover:underline text-slate-500 dark:text-slate-400" onclick="event.stopPropagation();">${escapeCompactText(cleanLoc)}</a></span>`);
      }
    }

    // Always render Driver / Taxi Card for activities with a title/location
    const actTaxiTitle = item.title || item.name || 'Activity';
    const actTaxiAddress = (item.subLocations ? String(item.subLocations).replace(/^Location:\s*/i, '').trim() : '') || item.cityName || '';
    if (actTaxiTitle || actTaxiAddress) {
      parts.push(`<button type="button" class="taxi-card-btn inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-semibold border cursor-pointer transition-colors" onclick="event.stopPropagation(); openDriverAddressCard({ title: '${escapeCompactText(actTaxiTitle)}', address: '${escapeCompactText(actTaxiAddress || actTaxiTitle)}', category: 'Activity / Sight', bookingRef: '${escapeCompactText(item.bookingRef || '')}' });" title="Show large driver card for taxi / arrival">🚖 Taxi Card</button>`);
    }

    if (item.attachments && item.attachments.length > 0 && typeof renderAttachmentsPillsHtml === 'function') {
      parts.push(renderAttachmentsPillsHtml(item.attachments));
    }

    if (parts.length > 0) {
      activityMetaHtml = `<div class="daily-timeline-meta" style="display: flex; align-items: center; gap: 6px; flex-wrap: wrap; margin-top: 6px;">${parts.join('')}</div>`;
    }
  }

  let stayMetaHtml = '';
  if (item.type === 'stay') {
    const parts = [];
    
    // 1. Provider
    if (item.provider) {
      parts.push(`<span class="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-medium border bg-slate-50 dark:bg-slate-800/60 text-slate-500 dark:text-slate-400 border-slate-200/50 dark:border-slate-700/50">🏨 ${escapeCompactText(item.provider)}</span>`);
    }
    
    // 2. Cost
    if (item.cost && parseFloat(item.cost) > 0) {
      parts.push(`<span class="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-medium border bg-emerald-50/50 dark:bg-emerald-950/20 text-emerald-600 dark:text-emerald-400 border-emerald-100/50 dark:border-emerald-900/30 font-mono">${formatCurrency(item.cost)}</span>`);
    }
    
    // 3. Status
    const clickHandler = isEditMode ? `event.stopPropagation(); openEditStayModal('${item.stayId}');` : '';
    const badge = getStayStatusBadgeHtml(item.status, clickHandler);
    if (badge) {
      parts.push(badge);
    }
    
    // 4. Booking Reference
    if (item.bookingRef) {
      parts.push(`<span class="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-medium border bg-blue-50/50 dark:bg-blue-950/20 text-blue-600 dark:text-blue-400 border-blue-100/50 dark:border-blue-900/30 font-mono">Ref: ${escapeCompactText(item.bookingRef)}</span>`);
    }

    // 5. location chip & Taxi Card
    let stayAddress = '';
    if (item.subLocations) {
      const cleanLoc = String(item.subLocations).replace(/^Location:\s*/i, '').trim();
      if (cleanLoc) {
        stayAddress = cleanLoc;
        let sophisticatedLoc = cleanLoc;
        let matchCity = item.cityName || '';
        if (!matchCity) {
          const parenMatch = cleanLoc.match(/\(([^)]+)\)/);
          if (parenMatch) matchCity = parenMatch[1].trim();
        }
        if (matchCity) {
          const cityObj = typeof getCityByName === 'function' ? getCityByName(matchCity) : null;
          const countryName = cityObj && cityObj.country ? cityObj.country : '';
          if (countryName && !cleanLoc.toLowerCase().includes(countryName.toLowerCase())) {
            sophisticatedLoc = `${cleanLoc}, ${countryName}`;
            stayAddress = sophisticatedLoc;
          }
        }
        parts.push(`<span class="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-medium border bg-slate-50 dark:bg-slate-800/60 text-slate-500 dark:text-slate-400 border-slate-200/50 dark:border-slate-700/50">📍 <a href="${getMapSearchUrl(sophisticatedLoc)}" target="_blank" rel="noopener noreferrer" class="hover:underline text-slate-500 dark:text-slate-400" onclick="event.stopPropagation();">${escapeCompactText(cleanLoc)}</a></span>`);
      }
    }
    
    // Always render Driver / Taxi Card for stays so mobile users can show address to drivers anytime
    const taxiCardAddress = stayAddress || item.cityName || '';
    const taxiCardTitle = item.title || item.name || 'Hotel Stay';
    parts.push(`<button type="button" class="taxi-card-btn inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-semibold border cursor-pointer transition-colors" onclick="event.stopPropagation(); openDriverAddressCard({ title: '${escapeCompactText(taxiCardTitle)}', address: '${escapeCompactText(taxiCardAddress)}', category: 'Hotel / Stay', bookingRef: '${escapeCompactText(item.bookingRef || '')}' });" title="Show large driver card for taxi / arrival">🚖 Taxi Card</button>`);

    if (item.attachments && item.attachments.length > 0 && typeof renderAttachmentsPillsHtml === 'function') {
      parts.push(renderAttachmentsPillsHtml(item.attachments));
    }

    if (parts.length > 0) {
      stayMetaHtml = `<div class="daily-timeline-meta" style="display: flex; align-items: center; gap: 6px; flex-wrap: wrap; margin-top: 6px;">${parts.join('')}</div>`;
    }
  }

  let transportMetaHtml = '';
  if (item.type === 'transport') {
    const parts = [];
    
    // 1. Provider & Code
    if (item.provider || item.routeCode) {
      const providerPart = [item.provider, item.routeCode].filter(Boolean).join(' ');
      parts.push(`<span class="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-medium border bg-slate-50 dark:bg-slate-800/60 text-slate-500 dark:text-slate-400 border-slate-200/50 dark:border-slate-700/50">${escapeCompactText(providerPart)}</span>`);
    }

    // 1b. Timezone Transition Badge
    if (item.journeyId) {
      const j = (typeof window !== 'undefined' && Array.isArray(window.journeys)) ? window.journeys.find(x => x.id === item.journeyId || x.journeyId === item.journeyId) : null;
      if (j && j.fromLocation && j.toLocation) {
        const fromTz = typeof getCityTimezone === 'function' ? getCityTimezone(j.fromLocation) : '';
        const toTz = typeof getCityTimezone === 'function' ? getCityTimezone(j.toLocation) : '';
        const tzBadgeText = (typeof formatTimezoneDeltaBadge === 'function' && fromTz && toTz)
          ? formatTimezoneDeltaBadge(fromTz, toTz, j.departureDate || j.dayDate || new Date())
          : '';
        if (tzBadgeText) {
          parts.push(`<span class="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-semibold border bg-amber-50 dark:bg-amber-950/20 text-amber-700 dark:text-amber-300 border-amber-200 dark:border-amber-800/50">${escapeCompactText(tzBadgeText)}</span>`);
        }
      }
    }
    
    // 2. Cross date note
    if (item.crossDateNote) {
      parts.push(`<span class="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-medium border bg-rose-50/50 dark:bg-rose-950/20 text-rose-600 dark:text-rose-400 border-rose-100/50 dark:border-rose-900/30 font-semibold">${escapeCompactText(item.crossDateNote)}</span>`);
    }
    
    // 3. Cost
    if (item.cost && parseFloat(item.cost) > 0) {
      parts.push(`<span class="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-medium border bg-emerald-50/50 dark:bg-emerald-950/20 text-emerald-600 dark:text-emerald-400 border-emerald-100/50 dark:border-emerald-900/30 font-mono">${formatCurrency(item.cost)}</span>`);
    }
    
    // 4. Status
    const clickHandler = isEditMode ? `event.stopPropagation(); editJourney('${item.journeyId}');` : '';
    const badge = getTransportStatusBadgeHtml(item.status, clickHandler);
    if (badge) {
      parts.push(badge);
    }
    
    // 5. Booking Reference
    if (item.bookingRef) {
      parts.push(`<span class="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-medium border bg-blue-50/50 dark:bg-blue-950/20 text-blue-600 dark:text-blue-400 border-blue-100/50 dark:border-blue-900/30 font-mono">Ref: ${escapeCompactText(item.bookingRef)}</span>`);
    }

    // 6. location chips
    if (item.subLocations) {
      const locParts = String(item.subLocations).split(' | ').map(p => p.trim()).filter(Boolean);
      locParts.forEach(part => {
        const colonIndex = part.indexOf(':');
        const label = colonIndex >= 0 ? part.slice(0, colonIndex).trim() : '';
        const value = colonIndex >= 0 ? part.slice(colonIndex + 1).trim() : part;
        if (value) {
          let sophisticatedLoc = value;
          let matchCity = '';
          const parenMatch = value.match(/\(([^)]+)\)/);
          if (parenMatch) {
            matchCity = parenMatch[1].trim();
          }
          if (matchCity) {
            const cityObj = typeof getCityByName === 'function' ? getCityByName(matchCity) : null;
            const countryName = cityObj && cityObj.country ? cityObj.country : '';
            if (countryName && !value.toLowerCase().includes(countryName.toLowerCase())) {
              sophisticatedLoc = `${value}, ${countryName}`;
            }
          }
          const displayLabel = label ? `${label}: ${value}` : value;
          parts.push(`<span class="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-medium border bg-slate-50 dark:bg-slate-800/60 text-slate-500 dark:text-slate-400 border-slate-200/50 dark:border-slate-700/50">📍 <a href="${getMapSearchUrl(sophisticatedLoc)}" target="_blank" rel="noopener noreferrer" class="hover:underline text-slate-500 dark:text-slate-400" onclick="event.stopPropagation();">${escapeCompactText(displayLabel)}</a></span>`);
        }
      });
    }

    // Taxi Card for transport destination
    const transitTaxiTitle = item.title || item.name || 'Transit Arrival';
    const transitTaxiAddress = (item.subLocations ? String(item.subLocations).replace(/.*To:\s*/i, '').replace(/.*Location:\s*/i, '').trim() : '') || item.cityName || '';
    if (transitTaxiTitle || transitTaxiAddress) {
      parts.push(`<button type="button" class="taxi-card-btn inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-semibold border cursor-pointer transition-colors" onclick="event.stopPropagation(); openDriverAddressCard({ title: '${escapeCompactText(transitTaxiTitle)}', address: '${escapeCompactText(transitTaxiAddress || transitTaxiTitle)}', category: 'Transit / Arrival', bookingRef: '${escapeCompactText(item.bookingRef || '')}' });" title="Show large driver card for taxi / arrival">🚖 Taxi Card</button>`);
    }

    if (item.alerts && item.alerts.length > 0 && typeof renderJourneyAlertBadgesHtml === 'function') {
      parts.push(renderJourneyAlertBadgesHtml(item.alerts));
    }

    if (item.attachments && item.attachments.length > 0 && typeof renderAttachmentsPillsHtml === 'function') {
      parts.push(renderAttachmentsPillsHtml(item.attachments));
    }

    if (parts.length > 0) {
      transportMetaHtml = `<div class="daily-timeline-meta" style="display: flex; align-items: center; gap: 6px; flex-wrap: wrap; margin-top: 6px;">${parts.join('')}</div>`;
    }
  }

  let typeColorClasses = 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-400';
  if (item.type === 'activity') {
    typeColorClasses = 'bg-purple-50 text-purple-600 dark:bg-purple-950/20 dark:text-purple-400 border border-purple-100/50 dark:border-purple-900/30';
  } else if (item.type === 'stay' || item.type === 'checkin' || item.type === 'checkout' || item.type === 'staying') {
    typeColorClasses = 'bg-amber-50 text-amber-600 dark:bg-amber-950/20 dark:text-amber-400 border border-amber-100/50 dark:border-amber-900/30';
  } else if (item.type === 'transport') {
    typeColorClasses = 'bg-blue-50 text-blue-600 dark:bg-blue-950/20 dark:text-blue-400 border border-blue-100/50 dark:border-blue-900/30';
  }

  return `
    <div class="daily-timeline-item daily-timeline-item-${escapeCompactText(item.type)} split-item-selectable ${item.done ? 'is-done' : ''} ${item.timelineShade ? `is-${item.timelineShade}` : ''}"
      onclick="handleSplitItemClick(this, event)"
      data-item-title="${escapeCompactText(item.title || '')}"
      data-item-type="${escapeCompactText(item.type || '')}"
      data-item-transport-type="${escapeCompactText(item.transportType || '')}"
      data-item-location="${escapeCompactText(item.location || item.subLocations || '')}"
      data-item-time="${escapeCompactText(item.startTime || item.time || '')}"
      data-item-cost="${escapeCompactText(item.cost || '')}"
      data-item-notes="${escapeCompactText(item.notes || '')}"
      data-item-provider="${escapeCompactText(item.provider || '')}"
      data-item-ref="${escapeCompactText(item.bookingRef || '')}"
      data-leg-index="${item.legIndex !== undefined ? item.legIndex : ''}"
      data-day-index="${item.dayIndex !== undefined ? item.dayIndex : ''}"
      data-item-index="${item.itemIndex !== undefined ? item.itemIndex : ''}"
      data-stay-id="${item.stayId || ''}"
      data-journey-id="${item.journeyId || ''}">
      <div class="${timeClass}"${timeOnClick}>${escapeCompactText(formatTimelineTimeRange(item.startTime, item.endTime))}</div>
      <div class="${markerClass}"${markerOnClick}><span>${item.icon}</span></div>
      <div class="daily-timeline-content">
        <div class="daily-timeline-title-row">
          <span class="daily-timeline-type px-1.5 py-0.5 rounded text-[9px] font-bold uppercase tracking-wider ${typeColorClasses}">${escapeCompactText(item.typeLabel || item.type)}</span>
          <div class="daily-timeline-title-and-checkbox flex-1 min-w-0 flex items-center gap-2 flex-wrap">
            <span class="daily-timeline-title">${escapeCompactText(item.title)}</span>
            ${badgeHtml}
          </div>
          ${checkboxHtml ? `<div class="daily-timeline-inline-check">${checkboxHtml}</div>` : ''}
        </div>
        ${item.type === 'activity' ? activityMetaHtml : item.type === 'stay' ? stayMetaHtml : item.type === 'transport' ? transportMetaHtml : `
          ${(item.meta || item.cost) ? `<div class="daily-timeline-meta">${escapeCompactText(item.meta || '')}${item.cost ? `<span class="timeline-inline-meta-cost"> · ${formatCurrency(item.cost)}</span>` : ''}</div>` : ''}
        `}
        ${item.notes ? `<div class="daily-timeline-notes">💬 ${escapeCompactText(item.notes)}</div>` : ''}
        ${item.subLocations && item.type !== 'activity' && item.type !== 'stay' && item.type !== 'transport' ? `<div class="daily-timeline-sub-locations">${renderJourneySubLocationTextHtml(item.subLocations)}</div>` : ''}
      </div>
      ${item.actionHtml ? `<div class="daily-timeline-actions">${item.actionHtml}</div>` : ''}
    </div>
  `;
}

function renderDailyTimeline(leg, legIndex, day, dayIndex, options = {}) {
  const journeysByJourneyId = options.journeysByJourneyId || getJourneysGroupedByJourneyId();
  const items = applyTimelineTravelShading(buildDailyTimelineItems(leg, legIndex, day, dayIndex, journeysByJourneyId));
  const compact = !!options.compact;
  const dayNotesText = typeof day?.notes === 'string'
    ? day.notes.trim()
    : (Array.isArray(day?.notes) ? day.notes.join('\n').trim() : '');
  const inlineNoteAction = (compact && typeof isEditMode !== 'undefined' && isEditMode && !dayNotesText)
    ? `<button type="button" class="timeline-inline-note-action" onclick="event.stopPropagation(); addDayNote(${legIndex}, ${dayIndex});" title="Add Day Note / Tip">📝 + Note</button>`
    : '';
  const empty = compact
    ? '<div class="compact-day-empty">No scheduled items yet.</div>'
    : '<div class="timeline-empty">No scheduled items yet. Add transport, stays, or activities to build the day.</div>';
  if (items.length === 0) {
    return inlineNoteAction
      ? `<div class="daily-timeline-shell daily-timeline-shell-compact"><div class="daily-timeline-heading-row"><span class="timeline-section-label">Timeline</span>${inlineNoteAction}</div>${empty}</div>`
      : empty;
  }
  const { scheduled, anytime } = getDailyTimelineBuckets(items);
  const mapAction = renderDailyTimelineMapAction(legIndex, dayIndex, items);
  const compactHeadingActions = [inlineNoteAction, mapAction].filter(Boolean).join('');
  const compactHeadingHtml = (compact && compactHeadingActions)
    ? `<div class="daily-timeline-heading-row"><span class="timeline-section-label">${scheduled.length ? 'Scheduled' : 'Day Timeline'}</span><div class="daily-timeline-heading-actions inline-flex items-center gap-1.5 flex-wrap justify-end">${compactHeadingActions}</div></div>`
    : (!compact && mapAction ? `<div class="daily-timeline-heading-row"><span class="timeline-section-label">Day Timeline</span>${mapAction}</div>` : '');
  const showSeparateScheduledLabel = scheduled.length > 0 && !(compact && compactHeadingActions);

  const scheduledRows = [];
  scheduled.forEach((item, idx) => {
    scheduledRows.push(renderDailyTimelineRow(item, compact));
    if (idx < scheduled.length - 1) {
      const nextItem = scheduled[idx + 1];
      const connectorHtml = renderDailyTimelineConnectorRow(item, nextItem, compact);
      if (connectorHtml) {
        scheduledRows.push(connectorHtml);
      }
    }
  });

  return `
    <div class="daily-timeline-shell ${compact ? 'daily-timeline-shell-compact' : ''}">
      ${compactHeadingHtml}
      ${scheduled.length ? `
        ${showSeparateScheduledLabel ? '<div class="timeline-section-label">Scheduled</div>' : ''}
        <div class="daily-timeline ${compact ? 'daily-timeline-compact' : ''}">
          ${scheduledRows.join('')}
        </div>
      ` : '<div class="timeline-empty">No timed entries yet. Add start times to build the day timeline.</div>'}
      ${anytime.length ? `
        <div class="timeline-section-label timeline-anytime-label">Anytime</div>
        <div class="daily-timeline ${compact ? 'daily-timeline-compact' : ''}">
          ${anytime.map(item => renderDailyTimelineRow(item, compact)).join('')}
        </div>
      ` : ''}
    </div>
  `;
}

function getLegStayNightCount(leg) {
  const staysData = Array.isArray(stays)
      ? stays
      : (typeof window !== 'undefined' && Array.isArray(window.stays) ? window.stays : []);

  if (!Array.isArray(staysData) || staysData.length === 0 || !leg) return 0;

  const legCityName = cleanCityNavLabel(leg.label || leg.subtitle || leg.desc || '').toLowerCase();
  const legCity = legCityName ? getCityByName(legCityName) : null;
  const legCityId = legCity ? legCity.id : (leg.id ? `city-${String(leg.id).replace(/^city-/, '')}` : '');
  const legCityIdNormalized = String(legCityId || '').toLowerCase();

  return staysData.reduce((total, stay) => {
    if (!stay) return total;

    // Check chronological bounding first: if leg has specific days generated,
    // the stay checkIn must fall within those days.
    if (leg.days && leg.days.length > 0) {
      const stayDate = String(stay.checkIn || '').split('T')[0];
      const fallsWithinDays = leg.days.some(d => String(d.date) === stayDate);
      if (!fallsWithinDays && stay.legId !== leg.id) {
        return total;
      }
    }

    const stayCityId = String(stay.cityId || '').toLowerCase();
    const stayCityName = cleanCityNavLabel(getCityNameForNavId(stay.cityId) || stay.city || '').toLowerCase();
    
    // Support "Bangkok (1)" matching
    let baseLegCityName = legCityName.replace(/\s*\(\d+\)$/, '').trim();
    
    const matchesLegCity =
        (legCityIdNormalized && stayCityId === legCityIdNormalized) ||
        (baseLegCityName && stayCityName === baseLegCityName) ||
        (legCityName && stayCityName === legCityName);

    if (!matchesLegCity && stay.legId !== leg.id) return total;

    const stayNights = Number(stay.nights) || (typeof calculateNightsBetween === 'function'
        ? calculateNightsBetween(stay.checkIn, stay.checkOut)
        : 0);

    return total + Math.max(0, stayNights);
  }, 0);
}

function getLegNightSummary(leg) {
  const stayNights = getLegStayNightCount(leg);
  if (stayNights > 0) {
    return {
      label: `${stayNights} night${stayNights !== 1 ? 's' : ''}`,
      isTransit: false,
      nights: stayNights
    };
  }

  if (isTransitLegForDisplay(leg)) {
    return {
      label: 'Day Transit / Stop',
      isTransit: true,
      nights: 0
    };
  }

  const fallbackNights = Array.isArray(leg && leg.days) && leg.days.length > 0 ? leg.days.length : 1;
  return {
    label: `${fallbackNights} night${fallbackNights !== 1 ? 's' : ''}`,
    isTransit: false,
    nights: fallbackNights
  };
}

function isTransitLegForDisplay(leg) {
  if (!leg || !Array.isArray(leg.days) || leg.days.length === 0) return false;
  if (getLegStayNightCount(leg) > 0) return false;
  if (leg.days.length > 1) return false;

  const legText = [
    leg.label,
    leg.subtitle,
    leg.desc,
    ...leg.days.flatMap(day => [day.desc, day.headline, day.accom, day.from, day.to])
  ]
      .filter(Boolean)
      .join(' ');

  return /(\bstopover\b|\bstop over\b|\ben route\b|\btransit\b|\btravel\b|\btransfer\b|\blayover\b|\bday transit\b|→|->)/i.test(legText);
}

function getLegTotalCost(leg) {
  const parseCost = window.parseCurrencyAmount || ((val) => {
    if (typeof val === 'number') return val;
    const s = String(val || '').replace(/[^0-9.-]/g, '');
    return parseFloat(s) || 0;
  });

  let total = 0;

  // 1. Sum up all day-level activity costs
  (leg.days || []).forEach(day => {
    (day.activityItems || []).forEach(item => {
      total += parseCost(item.cost);
    });
  });

  // 2. Add unassigned suggested activities
  (leg.suggestedActivities || []).forEach(activity => {
    const isAssigned = activity.assignedDayIdx !== null && activity.assignedDayIdx !== undefined;
    if (!isAssigned) {
      total += parseCost(activity.estCost);
    }
  });

  // 3. Sum stays costs (only check-in days within the leg)
  if (typeof getStayDisplayForDay === 'function') {
    (leg.days || []).forEach(day => {
      const staysForDay = getStayDisplayForDay(day.date, day.to);
      staysForDay.forEach(stayInfo => {
        if (stayInfo.type === 'checkin') {
          total += parseCost(stayInfo.cost);
        }
      });
    });
  } else {
    // Fallback to legacy accomItems
    (leg.days || []).forEach(day => {
      (day.accomItems || []).forEach(item => {
        total += parseCost(item.cost);
      });
    });
  }

  // 4. Sum up journey costs, deduplicated by their database entry ID
  if (typeof getDayJourneys === 'function') {
    const seenJourneys = new Set();
    (leg.days || []).forEach(day => {
      const journeysForDay = getDayJourneys(day.date, day.from, day.to, leg.id);
      journeysForDay.forEach(journey => {
        if (journey.legId && journey.legId !== leg.id) {
          return;
        }
        const key = journey.id || journey.journeyId;
        if (key && !seenJourneys.has(key)) {
          seenJourneys.add(key);
          total += parseCost(journey.cost);
        }
      });
    });
  } else {
    // Fallback to legacy transportItems
    (leg.days || []).forEach(day => {
      (day.transportItems || []).forEach(item => {
        total += parseCost(item.cost);
      });
    });
  }

  return total;
}

window.getLegTotalCost = getLegTotalCost;


// Track open day cards across rebuilds
let openDayCardIds = new Set();
let expandedFoodQuestLegs = new Set();
let expandedTipsLegs = new Set();
let expandedActivitiesLegs = new Set();
let initialItineraryPositionApplied = false;
let initialItineraryTarget = null;

function findItineraryPositionForDate(legs, dateValue) {
  if (!Array.isArray(legs) || !dateValue) return null;
  const normalizeFn = typeof normalizeTripDateValue === 'function' ? normalizeTripDateValue : null;
  const targetDate = normalizeFn
    ? normalizeFn(String(dateValue))
    : String(dateValue);
  if (!targetDate) return null;

  for (let legIndex = legs.length - 1; legIndex >= 0; legIndex--) {
    const leg = legs[legIndex];
    if (!leg) continue;
    const days = leg.days;
    if (!Array.isArray(days)) continue;
    for (let dayIndex = days.length - 1; dayIndex >= 0; dayIndex--) {
      const day = days[dayIndex];
      if (!day) continue;
      const dayDate = normalizeFn
        ? normalizeFn(day.date || '')
        : String(day.date || '');
      if (dayDate === targetDate) {
        // Arrival legs follow departure legs on shared travel dates, so the
        // later match best represents the city the traveler is up to.
        // Traversing backwards returns the last match in itinerary order immediately.
        return { leg, legIndex, day, dayIndex, dayKey: `${day.day}-${day.date}` };
      }
    }
  }
  return null;
}

function getCurrentTripPosition(dateValue = new Date()) {
  const today = typeof toLocalIsoDate === 'function'
    ? toLocalIsoDate(dateValue)
    : '';
  const target = findItineraryPositionForDate(appData, today);
  if (!target) return null;

  const destinationName = cleanCityNavLabel(target.day?.to || target.leg?.label || '');
  const city = getCityByName(destinationName);
  const legSequence = typeof getCompactMobileLegSequence === 'function'
    ? getCompactMobileLegSequence()
    : [];
  const cityIndex = legSequence.findIndex(entry =>
    entry.leg === target.leg || String(entry.leg?.id || '') === String(target.leg?.id || '')
  );

  return {
    ...target,
    cityId: city?.id || '',
    cityName: city?.name || destinationName,
    cityIndex: cityIndex >= 0 ? cityIndex : target.legIndex
  };
}

function applyCurrentTripPositionForTab(tabId, dateValue = new Date()) {
  const target = getCurrentTripPosition(dateValue);
  const cityFilter = target?.cityId || 'all';
  currentCityFilter = cityFilter;
  window.currentCityFilter = cityFilter;

  if (typeof buildCityNav === 'function') buildCityNav();

  if (tabId === 'itinerary') {
    if (typeof resetMobilePagerActiveIndex === 'function') {
      resetMobilePagerActiveIndex('compact-city-swipe');
      (appData || []).forEach(leg => resetMobilePagerActiveIndex(`compact-day-${leg.id}`));
    }
    if (target && typeof setMobilePagerActiveIndex === 'function') {
      setMobilePagerActiveIndex('compact-city-swipe', target.cityIndex);
      setMobilePagerActiveIndex(`compact-day-${target.leg.id}`, target.dayIndex);
    }
    initialItineraryTarget = target;
    buildItinerary();

    if (target) {
      requestAnimationFrame(() => {
        const legElement = document.getElementById(`leg-${target.leg.id}`);
        if (legElement && typeof window.scrollTo === 'function' && typeof scrollToElementWithNavOffset === 'function') {
          scrollToElementWithNavOffset(legElement);
        }
      });
    }
  } else if (tabId === 'transport') {
    buildTransportTab('all');
  } else if (tabId === 'accom') {
    buildAccomTab('all');
  }

  const cityNavList = document.querySelector('#cityNav .city-nav-list');
  if (target?.cityId && typeof cityNavList?.scrollTo === 'function' && typeof highlightCityNavByCityId === 'function') {
    requestAnimationFrame(() => highlightCityNavByCityId(target.cityId));
  }

  return target;
}

function initializeItineraryPositionForToday(dateValue = new Date()) {
  if (initialItineraryPositionApplied) return initialItineraryTarget;
  initialItineraryPositionApplied = true;

  const target = getCurrentTripPosition(dateValue);
  if (!target) return null;

  if (typeof setMobilePagerActiveIndex === 'function') {
    setMobilePagerActiveIndex('compact-city-swipe', target.cityIndex);
    setMobilePagerActiveIndex(`compact-day-${target.leg.id}`, target.dayIndex);
  }

  currentCityFilter = target.cityId || 'all';
  window.currentCityFilter = currentCityFilter;
  initialItineraryTarget = target;

  requestAnimationFrame(() => {
    const legElement = Array.from(document.querySelectorAll('#itinerary .leg')).find(element =>
      element.id === `leg-${target.leg.id}`
    );
    if (legElement && typeof window.scrollTo === 'function' && typeof scrollToElementWithNavOffset === 'function') {
      scrollToElementWithNavOffset(legElement);
    }
  });

  return initialItineraryTarget;
}

function isFoodQuestExpanded(legId) {
  return expandedFoodQuestLegs.has(legId);
}

function isTipsCardExpanded(legId) {
  return expandedTipsLegs.has(legId);
}

function isActivitiesCardExpanded(legId) {
  return expandedActivitiesLegs.has(legId);
}

function toggleFoodQuestDetails(e, legId) {
  if (e) {
    if (typeof e.stopPropagation === 'function') e.stopPropagation();
    if (typeof e.preventDefault === 'function') e.preventDefault();
  }
  const scrollX = window.scrollX || 0;
  const scrollY = window.scrollY || 0;
  const wasOpen = expandedFoodQuestLegs.has(legId);
  expandedTipsLegs.delete(legId);
  expandedActivitiesLegs.delete(legId);
  expandedFoodQuestLegs.delete(legId);
  if (!wasOpen) expandedFoodQuestLegs.add(legId);
  if (typeof rebuildCurrentView === 'function') rebuildCurrentView();
  requestAnimationFrame(() => window.scrollTo(scrollX, scrollY));
}

function toggleTipsCardDetails(e, legId) {
  if (e) {
    if (typeof e.stopPropagation === 'function') e.stopPropagation();
    if (typeof e.preventDefault === 'function') e.preventDefault();
  }
  const scrollX = window.scrollX || 0;
  const scrollY = window.scrollY || 0;
  const wasOpen = expandedTipsLegs.has(legId);
  expandedFoodQuestLegs.delete(legId);
  expandedActivitiesLegs.delete(legId);
  expandedTipsLegs.delete(legId);
  if (!wasOpen) expandedTipsLegs.add(legId);
  if (typeof rebuildCurrentView === 'function') rebuildCurrentView();
  requestAnimationFrame(() => window.scrollTo(scrollX, scrollY));
}

function toggleActivitiesCardDetails(e, legId) {
  if (e) {
    if (typeof e.stopPropagation === 'function') e.stopPropagation();
    if (typeof e.preventDefault === 'function') e.preventDefault();
  }
  const scrollX = window.scrollX || 0;
  const scrollY = window.scrollY || 0;
  const wasOpen = expandedActivitiesLegs.has(legId);
  expandedTipsLegs.delete(legId);
  expandedFoodQuestLegs.delete(legId);
  expandedActivitiesLegs.delete(legId);
  if (!wasOpen) expandedActivitiesLegs.add(legId);
  if (typeof rebuildCurrentView === 'function') rebuildCurrentView();
  requestAnimationFrame(() => window.scrollTo(scrollX, scrollY));
}

function buildItinerary() {
  // Check window.isCompactView for cross-module access
  const isCompact = typeof window !== 'undefined' && window.isCompactView;
  const isMobile = typeof isMobileViewport === 'function' ? isMobileViewport() : (window.innerWidth <= 768);
  // Desktop itinerary default: compact card/chip renderer.
  if (!isMobile || isCompact) {
    if (isMobile) buildCompactItinerary();
    else buildCompactItineraryDesktop();
    return;
  }


  // Save open state of day cards before rebuilding
  openDayCardIds.clear();
  document.querySelectorAll('.day-card.open').forEach(card => {
    const preservedDayKey = card.getAttribute('data-day-key');
    if (preservedDayKey) {
      openDayCardIds.add(preservedDayKey);
      return;
    }
    const dayBar = card.querySelector('.day-bar');
    if (dayBar) {
      const dayNum = dayBar.querySelector('.day-num')?.textContent;
      const dayName = dayBar.querySelector('.day-name')?.textContent;
      if (dayNum && dayName) {
        openDayCardIds.add(`${dayName}-${dayNum}`);
      }
    }
  });

  const journeysByJourneyId = getJourneysGroupedByJourneyId();
  const container = document.getElementById('itinerary');
  container.innerHTML = '';

  appData.forEach((leg, legIndex) => {
    const section = document.createElement('div');
    section.className = 'leg';
    section.id = 'leg-' + leg.id;
    section.style.borderLeft = `6px solid ${escapeHtmlText(leg.colour)}`;

    const daysCount = leg.days.length;

    // Detect transit legs based on whether there are any stays overlapping with this leg
    let isTransit = false;
    if (daysCount > 0) {
      const firstDay = leg.days[0].date;
      const lastDay = leg.days[leg.days.length - 1].date;
      const skipCityNames = ['Home', 'In transit', 'Between cities', 'TBC', '', 'Return', 'Departure', 'Arrival'];
      const cleanLabel = (leg.label || '')
          .replace(/[\u{1F1E6}-\u{1F1FF}]/gu, '')
          .replace(/[\u{1F300}-\u{1F9FF}]/gu, '')
          .replace(/[\u{2600}-\u{26FF}]/gu, '')
          .replace(/[\u{2700}-\u{27BF}]/gu, '')
          .replace(/\p{Emoji}/gu, '')
          .replace(/\s*\([^)]*\)/gu, '')
          .replace(/[^\p{L}\p{N}\s'-]/gu, '')
          .trim();
      const labelLooksTransit = /(\bto\b|via|transit|travel|flight|train|bus|→|->)/i.test(leg.label || '');
      const hasDestinationDay = leg.days.some(day =>
          day.from &&
          day.to &&
          day.from === day.to &&
          !skipCityNames.includes(day.to)
      );
      const labelMatchesDayCity = cleanLabel && leg.days.some(day =>
          (day.to && cleanLabel.toLowerCase() === day.to.toLowerCase()) ||
          (day.from && cleanLabel.toLowerCase() === day.from.toLowerCase())
      );

      // Check if any stays overlap with this legs dates
      const hasStays = (typeof stays !== 'undefined' && Array.isArray(stays)) ? stays.some(s => {
        return s.checkIn && s.checkOut && s.checkIn <= lastDay && s.checkOut >= firstDay;
      }) : false;

      // Also check old accomItems for backward compatibility
      const hasOldAccom = leg.days.some(d => d.accomItems && d.accomItems.length > 0);

      // If no accommodation at all, its likely a transit leg
      if (!hasStays && !hasOldAccom) {
        isTransit = labelLooksTransit || (!hasDestinationDay && !labelMatchesDayCity);
      } else if (daysCount === 1) {
        // For single-day legs, check if its a city mismatch
        const toCity = leg.days[0].to;
        if (!labelMatchesDayCity && !hasDestinationDay && !(leg.label || '').includes(toCity) && leg.days[0].from !== toCity) {
          isTransit = true;
        }
      }
    }

    const nightSummary = getLegNightSummary(leg);
    const nightLabel = nightSummary.isTransit ? '✈️ Day Transit / Stop' : nightSummary.label;
    const badgeClass = nightSummary.isTransit || isTransit ? 'leg-night-count badge-transit' : 'leg-night-count';

    const firstDateObj = daysCount > 0 ? leg.days[0] : null;
    const lastDateObj = daysCount > 0 ? leg.days[daysCount - 1] : null;
    const firstDateStr = firstDateObj ? `${firstDateObj.day} ${firstDateObj.date}` : '';
    const lastDateStr = lastDateObj ? `${lastDateObj.day} ${lastDateObj.date}` : '';
    const dateRange = (firstDateStr && lastDateStr && firstDateStr !== lastDateStr) ? `${firstDateStr} – ${lastDateStr}` : firstDateStr;

    const unassigned = (leg.suggestedActivities||[]).filter(s => s.assignedDayIdx === null || s.assignedDayIdx === undefined);
    const subtitle = unassigned.length === 0 ? "All suggested activities assigned! 🎉" : `Remaining Ideas: ${unassigned.slice(0, 3).map(s => s.title.split('—')[0].trim()).join(', ')}${unassigned.length > 3 ? '...' : ''}`;

    const legCost = getLegTotalCost(leg);
    const legMetrics = getTripDayMetrics(leg.id || legIndex);

    let html = `
    <div class="leg-header" style="background:${escapeHtmlText(leg.colour)}" onclick="toggleLeg(this)">
      <div class="leg-header-top">
        <div style="display:flex; align-items:center; gap:10px; flex-wrap:wrap; min-width:0;">
          <h2 contenteditable="${isEditMode}" onclick="event.stopPropagation()" onblur="updateData(${legIndex}, 'label', this.innerText)">${getLegHeaderLabelWithFlag(leg.label)}</h2>
          <span style="opacity:0.8; font-size:0.9rem; font-family:'DM Mono', monospace;">${dateRange}</span>
          ${legMetrics.legTripDayRange ? `<span class="leg-trip-days-badge bg-white/20 text-white font-semibold px-2.5 py-0.5 rounded-full text-xs tracking-wide border border-white/30 whitespace-nowrap">${escapeHtmlText(legMetrics.legTripDayRange)}</span>` : ''}
        </div>
        <div style="display:flex; align-items:center; gap:10px; margin-left:auto; flex-wrap:nowrap;">
          <div class="hidden sm:flex shrink-0 px-3 py-1 bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 text-sm font-bold rounded-full shadow-sm border border-slate-200 dark:border-slate-700 mr-2" title="Leg estimated cost">${formatCurrency(legCost)}</div>
          <button type="button" class="hidden sm:inline-flex items-center gap-1 px-2.5 py-1 bg-purple-50 hover:bg-purple-100 dark:bg-purple-950/60 dark:hover:bg-purple-900 text-purple-700 dark:text-purple-300 font-semibold text-xs rounded-full border border-purple-200 dark:border-purple-800 shadow-xs mr-1 transition-all" onclick="event.stopPropagation(); if (typeof openScopedCityAiCoPilot === 'function') openScopedCityAiCoPilot(${legIndex});" title="Plan or rebalance entire city stay with AI">✨ AI City Stay</button>
          <span class="${badgeClass}">${nightLabel}</span>
          ${isEditMode ? `<button class="header-del-btn" title="Add a day to this leg" onclick="event.stopPropagation(); adjustLegDays(${legIndex}, 1)">+</button>` : ''}
          ${isEditMode ? `<button class="header-del-btn" title="Remove a day from this leg" onclick="event.stopPropagation(); adjustLegDays(${legIndex}, -1)">−</button>` : ''}
          ${isEditMode ? `<button class="header-del-btn" title="Edit Leg" onclick="event.stopPropagation(); openLegEditorDirect(${legIndex})">✎</button>` : ''}
          ${isEditMode ? `<button class="header-del-btn" title="Delete Leg" onclick="event.stopPropagation(); deleteLeg(${legIndex})">🗑️</button>` : ''}
          <span class="leg-chevron">▼</span>
        </div>
      </div>
      <div class="leg-subtitle">${subtitle}</div>
    </div>
    <div class="leg-content">
    `;

    // Get emoji for activity category
    const getCategoryEmoji = (cat) => {
      const emojis = { fitness: '🏃', sight: '🏛️', attraction: '🎢', wellness: '🧘', food: '🍽️', tour: '🚌', event: '🗓️', audioTour: '\uD83C\uDFA7' };
      return emojis[cat] || '📌';
    };

    html += `<div class="itinerary-leg-panels flex flex-col md:grid md:grid-cols-3 gap-4 md:gap-5 p-4 md:p-5 border-b border-slate-200/80 dark:border-slate-700/80 bg-slate-100/60 dark:bg-slate-900/40">
      <div class="itinerary-info-panel itinerary-info-panel-tips flex flex-col min-w-0 p-4 md:p-5 border border-slate-200/80 dark:border-slate-700/80 rounded-xl bg-white dark:bg-slate-800 shadow-sm hover:shadow-md transition-shadow">
        <h4 class="itinerary-panel-title flex items-center justify-between mb-3 text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">💡 Tips</h4>
        <ul class="itinerary-panel-list tips-list flex flex-col gap-2 mt-1.5 pl-4">${(leg.legTips || []).map((t, i) => `<li class="compact-tip-item group" style="position:relative;"><button class="del-btn opacity-0 group-hover:opacity-100 transition-opacity absolute -left-5 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-red-500 rounded" title="Delete Tip" onclick="event.stopPropagation(); deleteLegTip(${legIndex}, ${i})">×</button>${renderCompactEmojiLine({emoji: '💡', text: `<span class="flex-1 outline-none min-w-0 break-words" contenteditable="${isEditMode}" onblur="updateLegTip(${legIndex}, ${i}, this.innerText)">${t.text || t}</span>`})}</li>`).join('')}</ul>
        ${isEditMode ? `<button class="add-btn mt-3 text-left text-xs font-medium text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 opacity-50 hover:opacity-100 transition-opacity" onclick="event.stopPropagation(); addLegTip(${legIndex})">+ Add Tip</button>` : ''}
      </div>
      <div class="itinerary-info-panel itinerary-info-panel-food flex flex-col min-w-0 p-4 md:p-5 border border-slate-200/80 dark:border-slate-700/80 rounded-xl bg-white dark:bg-slate-800 shadow-sm hover:shadow-md transition-shadow">
        <h4 class="itinerary-panel-title flex items-center justify-between mb-3 text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">🍔 Food Quests</h4>
        <ul class="itinerary-panel-list food-list flex flex-col gap-2 mt-1.5 pl-4">${(leg.cityFood || []).map((f, i) => `<li class="compact-food-quest-item group" style="position:relative;"><button class="del-btn opacity-0 group-hover:opacity-100 transition-opacity absolute -left-5 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-red-500 rounded" title="Delete Food" onclick="event.stopPropagation(); deleteFood(${legIndex}, ${i})">×</button><label class="compact-food-quest-label"><input type="checkbox" class="compact-food-quest-checkbox" ${f.done ? 'checked' : ''} onchange="event.stopPropagation(); toggleFoodCompleted(event, ${legIndex}, ${i})"><span class="compact-food-quest-text flex-1 outline-none min-w-0 break-words" contenteditable="${isEditMode}" onblur="updateFoodText(${legIndex}, ${i}, this.innerText)" style="${f.done ? 'text-decoration:line-through;opacity:0.6' : ''}">${f.text}</span></label></li>`).join('')}</ul>
        ${isEditMode ? `<button class="add-btn mt-3 text-left text-xs font-medium text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 opacity-50 hover:opacity-100 transition-opacity" onclick="event.stopPropagation(); addFood(${legIndex})">+ Add Food</button>` : ''}
      </div>
      <div class="itinerary-info-panel itinerary-info-panel-activities flex flex-col min-w-0 p-4 md:p-5 border border-slate-200/80 dark:border-slate-700/80 rounded-xl bg-white dark:bg-slate-800 shadow-sm hover:shadow-md transition-shadow">
        <h4 class="itinerary-panel-title flex items-center justify-between mb-3 text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">📌 Suggested Activities</h4>
        <ul class="itinerary-panel-list activity-list unified-activities flex flex-col gap-2 mt-1.5 pl-4">${(leg.suggestedActivities || [])
          .map((activity, activityIdx) => ({ activity, activityIdx }))
          .filter(({ activity }) => activity && (activity.assignedDayIdx === null || activity.assignedDayIdx === undefined))
          .map(({ activity, activityIdx }) => {
      const isAssigned = activity.assignedDayIdx !== null && activity.assignedDayIdx !== undefined;
      let isCompleted = false; let dayLabel = '';
      if (isAssigned && leg.days[activity.assignedDayIdx]) {
        dayLabel = leg.days[activity.assignedDayIdx].date;
        const matchTexts = typeof getSuggestedActivityMatchTexts === 'function'
          ? getSuggestedActivityMatchTexts(activity)
          : [activity.title];
        const matchedActivity = (leg.days[activity.assignedDayIdx].activityItems || []).find(a => matchTexts.includes(String(a.text || '').trim()));
        if (matchedActivity && matchedActivity.done) isCompleted = true;
      }
      const badgeStateClass = isCompleted ? 'is-complete' : 'is-scheduled';
      const badgeIcon = isCompleted ? '✓' : '✓';
      const badgeHoverText = isCompleted ? `Completed on ${dayLabel}` : (isAssigned ? `Scheduled for ${dayLabel}` : 'Drag to day');
      const categoryEmoji = getCompactActivityCategoryEmoji(activity.category);
      const notesMetaHtml = activity.notes ? ` · <span class="sight-inline-meta-notes" title="${escapeHtmlText(activity.notes)}">💬 ${escapeHtmlText(activity.notes)}</span>` : '';
      const actionIcon = isAssigned ? '›' : '📌';
      const actionTitle = isAssigned ? 'Move to another day' : 'Assign to day';
      const dragClass = isAssigned ? 'assigned-sight' : 'draggable-sight';
      const dragAttrs = !isAssigned ? ` draggable="true" ondragstart="handleDragStart(event, ${legIndex}, 'activity', ${activityIdx})"` : '';
      return `<li class="compact-suggested-activity-item group ${dragClass}"${dragAttrs} style="position:relative;">
        <button class="del-btn opacity-0 group-hover:opacity-100 transition-opacity absolute -left-5 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-red-500 rounded" title="Delete" onclick="event.stopPropagation(); deleteActivity(${legIndex}, ${activityIdx})">×</button>
        <span class="compact-suggested-activity-emoji">${categoryEmoji}</span>
        <span class="compact-suggested-activity-text flex-1 outline-none min-w-0 break-words" contenteditable="${isEditMode}" onblur="updateSightPool(${legIndex}, ${activityIdx}, 'title', this.innerText)" style="${isCompleted ? 'text-decoration:line-through;opacity:0.6;' : ''}">${escapeCompactText(activity.title)}</span>
        <span class="compact-suggested-activity-meta">
          ${getActivityStatusBadgeHtml(activity.status, isEditMode ? `event.stopPropagation(); toggleSuggestedActivityStatus(event, ${legIndex}, ${activityIdx});` : '')}
          ${activity.estTime ? `<span class="compact-suggested-activity-time outline-none" contenteditable="${isEditMode}" onblur="updateSightPool(${legIndex}, ${activityIdx}, 'estTime', this.innerText)">⏱️ ${escapeCompactText(activity.estTime)}</span>` : ''}
          ${activity.estCost ? `<span class="compact-suggested-activity-cost outline-none" contenteditable="${isEditMode}" onblur="updateSightPool(${legIndex}, ${activityIdx}, 'estCost', this.innerText)">$${escapeCompactText(activity.estCost)}</span>` : ''}
        </span>
        <button type="button" class="compact-activity-action-btn flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-full bg-slate-100 dark:bg-slate-700/50 hover:bg-slate-200 dark:hover:bg-slate-600 text-slate-600 dark:text-slate-300 transition-colors ml-auto" onclick="event.stopPropagation(); openActivityAssignModal(${legIndex}, ${activityIdx})" title="${actionTitle}">
          <span class="text-base">${actionIcon}</span>
        </button>
      </li>`;
    }).join('')}</ul>
        ${isEditMode ? `<button class="add-btn mt-3 text-left text-xs font-medium text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 opacity-50 hover:opacity-100 transition-opacity" onclick="event.stopPropagation(); addActivity(${legIndex})">+ Add Activity</button>` : ''}
      </div>
    </div>`;

    leg.days.forEach((day, dayIndex) => {
      const cityHTML = day.from === day.to ? `<span class="city-same">${day.from}</span>` : `${day.from} <span style="opacity:0.4">→</span> ${day.to}`;
      const customDayTitle = getCustomDayTitle(day, day.to);
      let dayHeadingHtml = cityHTML;
      if (customDayTitle) {
        if (customDayTitle.toLowerCase().includes(String(day.to || '').toLowerCase())) {
          dayHeadingHtml = `<span class="day-custom-title font-semibold text-slate-800 dark:text-slate-200">${escapeHtmlText(customDayTitle)}</span>`;
        } else {
          dayHeadingHtml = `${cityHTML} <span class="day-title-separator text-slate-400 dark:text-slate-500 mx-1.5 font-normal">•</span> <span class="day-custom-title font-medium text-teal-700 dark:text-teal-300">${escapeHtmlText(customDayTitle)}</span>`;
        }
      }
      const dayTotal = getDayTotal(day);

      // Get journeys for this day
      const dayJourneys = getDayJourneys(day.date, day.from, day.to, leg.id);

      // Check if this day should be open
      const dayKey = `${day.day}-${day.date}`;
      const shouldBeOpen = openDayCardIds.has(dayKey) || initialItineraryTarget?.dayKey === dayKey;
      const openClass = shouldBeOpen ? 'open' : '';
      const dayDateLabel = typeof formatTripDateForDisplay === 'function' ? formatTripDateForDisplay(day.date) : day.date;
      const dayViewMode = typeof window !== 'undefined' && window.itineraryDayViewMode === 'grouped' ? 'grouped' : 'timeline';
      const stayingHeadingNote = renderStayingHeadingNote(day.date, day.to);

      const dayMetrics = getTripDayMetrics(leg.id || legIndex, dayIndex);

      html += `
      <div id="day-${legIndex}-${dayIndex}" class="day-card group flex flex-col mb-4 overflow-hidden bg-white/90 dark:bg-slate-800/90 border border-slate-200/60 dark:border-slate-700/60 rounded-xl shadow-sm transition-all duration-300 ${openClass}" data-day-key="${escapeCompactText(dayKey)}" data-day-index="${dayIndex}" data-leg-index="${legIndex}" data-leg-id="${escapeCompactText(leg.id)}">
        <div class="day-bar flex items-center p-3 sm:p-4 cursor-pointer hover:bg-slate-50 dark:hover:bg-slate-700/50 transition-colors relative" style="border-left: 5px solid var(--leg-colour, ${escapeHtmlText(leg.colour)})" onclick="toggleCard(this)">
          <div class="day-date w-16 sm:w-20 shrink-0 text-center flex flex-col items-center justify-center border-r border-slate-200 dark:border-slate-700 pr-3 sm:pr-4 mr-3 sm:mr-4"><span class="day-num text-xl sm:text-2xl font-bold text-slate-800 dark:text-slate-100 tracking-tight">${dayDateLabel}</span><span class="day-name text-xs sm:text-sm font-semibold text-slate-500 dark:text-slate-400 uppercase tracking-wider">${day.day || ''}</span>${dayMetrics.globalDayIndex ? `<span class="day-trip-num text-[0.7rem] font-bold text-teal-600 dark:text-teal-400 bg-teal-50 dark:bg-teal-900/40 px-1.5 py-0.5 rounded mt-1 border border-teal-200 dark:border-teal-800" title="Trip Day ${dayMetrics.globalDayIndex} of ${dayMetrics.totalTripDays}">#${dayMetrics.globalDayIndex}</span>` : ''}</div>
          <div class="day-title flex-1 min-w-0 pr-4"><div class="day-cities text-sm sm:text-base font-semibold text-slate-800 dark:text-slate-200 truncate mb-1">${dayHeadingHtml}</div>${stayingHeadingNote}<div class="day-desc text-xs sm:text-sm text-slate-500 dark:text-slate-400 truncate outline-none" contenteditable="${isEditMode}" onclick="event.stopPropagation()" onblur="updateDayData(${legIndex}, ${dayIndex}, 'desc', this.innerText)">${day.desc}</div></div>
          ${dayTotal ? `<div class="day-total-cost hidden sm:flex shrink-0 px-3 py-1.5 bg-slate-100 dark:bg-slate-700 text-slate-600 dark:text-slate-300 text-sm font-bold rounded-full border border-slate-200 dark:border-slate-600 shadow-inner mr-4" title="Total estimated cost for the day">${dayTotal}</div>` : ''}<span class="day-chevron shrink-0 w-8 h-8 flex items-center justify-center text-slate-400 transition-transform duration-300 bg-slate-100 dark:bg-slate-700/50 rounded-full group-[.open]:rotate-180">▼</span>
        </div>
        <div class="day-detail hidden group-[.open]:block border-t border-slate-100 dark:border-slate-700 bg-slate-50/50 dark:bg-slate-800/30 p-4 sm:p-5"><div class="day-planner-shell day-planner-shell-${dayViewMode}">
          <div class="day-view-panel day-view-panel-timeline">
          <div class="detail-block bg-white dark:bg-slate-800 rounded-xl p-4 sm:p-5 shadow-sm border border-slate-200/80 dark:border-slate-700/80 drop-zone" onclick="event.stopPropagation()" ondragover="handleDragOver(event)" ondragleave="handleDragLeave(event)" ondrop="handleDrop(event, ${legIndex}, ${dayIndex})">
            ${renderDailyTimeline(leg, legIndex, day, dayIndex, { journeysByJourneyId })}
          </div>
          </div>
          <div class="day-view-panel day-view-panel-grouped"><div class="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4 md:gap-5 mt-4">

          <div class="detail-block block-transport flex flex-col min-w-0 p-4 border border-slate-200 shadow-sm rounded-xl bg-white dark:bg-slate-800 transition-shadow hover:shadow-md">
            <h4 class="flex items-center justify-between mb-3 text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">Transport</h4><div class="item-list space-y-2">
            ${(() => {
              return dayJourneys.map((journey) => {
        const status = normalizeItemStatus(journey.status);
        const icon = getTransportIcon(journey.transportType);
        const showRef = status === 'booked' || status === 'confirmed';
        const gid = journey.journeyId || journey.id;
        const segs = (gid && journeysByJourneyId.get(gid)) || [];
        // For multi-leg journeys, show the full route chain; otherwise show name or route
        let label = '';
        if (journey.isMultiLeg && journey.journeyId) {
          const stops = segs.length > 0
              ? [segs[0].fromLocation, ...segs.map(s => s.toLocation)].join(' → ')
              : (journey.journeyName || journey.fromLocation + ' → ' + journey.toLocation);
          label = `${icon} ${journey.journeyName ? journey.journeyName + ' · ' : ''}${stops}`;
        } else {
          label = `${icon} ${journey.journeyName || journey.notes || journey.fromLocation + ' → ' + journey.toLocation}`;
        }

        // Show departure time if available
        const timeHint = journey.departureTime ? ` <span style="color:#999;font-size:0.75rem;font-family:monospace;">${journey.departureTime}</span>` : '';

        const subLocations = formatJourneySubLocationText(segs.length > 0 ? segs : [journey]);

        return `<div class="cost-item journey-item flex items-start justify-between gap-3 p-3 bg-slate-50 dark:bg-slate-700/30 rounded-lg border border-slate-200/50 dark:border-slate-600/50 text-sm hover:shadow-md transition-shadow group">
                <button class="del-btn opacity-0 group-hover:opacity-100 transition-opacity p-1 text-slate-400 hover:text-red-500 rounded" title="Remove Journey" onclick="event.stopPropagation(); deleteJourney('${journey.id}'); rebuildCurrentView();">×</button>
                <div class="cost-item-text" style="display: flex; flex-direction: column; gap: 4px;">
                  <span class="font-medium text-slate-700 dark:text-slate-200">${label}${timeHint}</span>
                  ${subLocations ? `<div class="daily-timeline-sub-locations" style="padding-left: 0; margin-top: 2px;">${renderJourneySubLocationTextHtml(subLocations)}</div>` : ''}
                </div>
                <div class="cost-item-actions flex flex-col items-end gap-1.5 shrink-0">
                  ${renderStatusBadge(status, {
                    onClick: isEditMode ? `event.stopPropagation(); toggleJourneyStatus('${journey.id}');` : '',
                    title: 'Change transport status'
                  })}
                  ${showRef ? `<input type="text" class="booking-ref-input confirmed text-xs px-1.5 py-0.5 border border-slate-200 dark:border-slate-600 rounded bg-white dark:bg-slate-800 w-24 text-right focus:outline-none focus:ring-1 focus:ring-emerald-500" value="${journey.bookingReference || ''}" placeholder="Ref #" onchange="event.stopPropagation(); updateJourneyBookingRef('${journey.id}', this.value);" ${isEditMode ? '' : 'disabled'}/>` : ''}
                  <span class="budget-field text-slate-600 dark:text-slate-400 font-mono text-sm mt-1">$<span class="outline-none" contenteditable="${isEditMode}" onblur="updateJourneyCost('${journey.id}', this.innerText)">${formatCurrency(journey.cost || '0', { includeSymbol: false })}</span></span>
                </div>
              </div>`;
      }).join('');
            })()}
            </div>${isEditMode ? `<button class="add-btn" onclick="event.stopPropagation(); openAddJourneyModal();">+ Add Journey</button>` : ''}
          </div>


<div class="detail-block block-accom flex flex-col min-w-0 p-4 border border-slate-200 shadow-sm rounded-xl bg-white dark:bg-slate-800 transition-shadow hover:shadow-md">
<h4 class="flex items-center justify-between mb-3 text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">Accommodation</h4><div class="item-list space-y-2">
${(() => {
        const dayStayInfo = getStayDisplayForDay(day.date, day.to);
        if (dayStayInfo.length === 0) {
          const isLastDay = dayIndex === (leg.days ? leg.days.length - 1 : 0);
          if (!isLastDay) {
            return `<div class="p-3 bg-amber-50 dark:bg-amber-900/20 text-amber-600 dark:text-amber-500 text-sm rounded border border-amber-200 dark:border-amber-800/50 font-medium flex items-center gap-2 cursor-pointer hover:bg-amber-100 dark:hover:bg-amber-900/40 transition-colors" onclick="event.stopPropagation(); if(typeof openAddStayModal === 'function') openAddStayModal('${leg.id}', '${day.date}');">
                <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"></path><line x1="12" y1="9" x2="12" y2="13"></line><line x1="12" y1="17" x2="12.01" y2="17"></line></svg>
                Accommodation needed for tonight
            </div>`;
          }
          return '';
        }
        return dayStayInfo.map(info => {
          const icon = info.type === 'checkin' ? '🏨' : info.type === 'checkout' ? '🚪' : '🏨';
          const label = info.type === 'checkin' ? 'Check-in' : info.type === 'checkout' ? 'Check-out' : 'Staying';
          const stayLoc = info.location ? (() => {
            let loc = info.location;
            const cleanCity = String(day.to).trim();
            if (cleanCity && !loc.toLowerCase().includes(cleanCity.toLowerCase())) {
              loc = `${loc} (${cleanCity})`;
            }
            return `Location: ${loc}`;
          })() : '';

          return `<div class="cost-item flex items-start justify-between gap-3 p-3 bg-slate-50 dark:bg-slate-700/30 rounded-lg border border-slate-200/50 dark:border-slate-600/50 text-sm">
        <div class="cost-item-text" style="display: flex; flex-direction: column; gap: 4px;">
          <span class="font-medium text-slate-700 dark:text-slate-200">${icon} <strong>${label}:</strong> ${info.propertyName}${info.provider ? ` <span class="text-slate-500 font-normal">via ${info.provider}</span>` : ''}${info.cost ? `<span class="accom-inline-meta-cost text-slate-500 font-mono text-xs ml-1">(${formatCurrency(info.cost)})</span>` : ''}</span>
          ${stayLoc ? `<div class="daily-timeline-sub-locations" style="padding-left: 0; margin-top: 2px;">${renderJourneySubLocationTextHtml(stayLoc)}</div>` : ''}
        </div>
        <div class="cost-item-actions flex flex-col items-end gap-1.5 shrink-0">
          ${renderStatusBadge(info.status || 'planned', { title: 'Stay status' })}
          ${info.bookingRef ? `<span class="booking-ref text-[10px] font-mono text-slate-500 bg-slate-200 dark:bg-slate-600 px-1.5 py-0.5 rounded">${info.bookingRef}</span>` : ''}
        </div>
      </div>`;
        }).join('');
      })()}
</div>${isEditMode ? `<button class="add-btn" onclick="event.stopPropagation(); openAddStayModal()">+ Add Stay</button>` : ''}
</div>

          <div class="detail-block block-activities drop-zone flex flex-col min-w-0 p-4 border border-slate-200 shadow-sm rounded-xl bg-white dark:bg-slate-800 transition-shadow hover:shadow-md" ondragover="handleDragOver(event)" ondragleave="handleDragLeave(event)" ondrop="handleDrop(event, ${legIndex}, ${dayIndex})">
            <h4 class="flex items-center justify-between mb-3 text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">Planned Activities</h4><div class="item-list space-y-2">
            ${(day.activityItems || []).map((item, i) => {
              const matched = typeof findAssignedSuggestedActivity === 'function'
                ? findAssignedSuggestedActivity(legIndex, dayIndex, item.text, item.activityId)
                : null;
              let locationVal = item.location || '';
              if (!locationVal && matched && matched.location) {
                locationVal = matched.location;
              }
    const split = getActivityDisplayTitle(item.text);
              if (!locationVal) {
                locationVal = split.location;
              }
              const activityLoc = locationVal ? (() => {
                let loc = locationVal;
                const cleanCity = String(day.to || day.from || '').trim();
                if (cleanCity && !loc.toLowerCase().includes(cleanCity.toLowerCase())) {
                  loc = `${loc} (${cleanCity})`;
                }
                return `Location: ${loc}`;
              })() : '';
              const locHtml = activityLoc ? `<div class="daily-timeline-sub-locations timeline-sub-locations-inline">${renderJourneySubLocationTextHtml(activityLoc)}</div>` : '';
              let notes = item.notes || '';
              if (!notes && matched && matched.notes) {
                notes = matched.notes;
              }
              const notesHtml = notes ? `<div class="daily-timeline-notes timeline-notes-inline">💬 ${escapeCompactText(notes)}</div>` : '';
              return `
                <div class="cost-item flex items-start justify-between gap-3 p-3 bg-slate-50 dark:bg-slate-700/30 rounded-lg border border-slate-200/50 dark:border-slate-600/50 text-sm hover:shadow-md transition-shadow group">
                  <div class="cost-item-text" style="display: flex; flex-direction: column; gap: 4px;">
                    <div style="display: flex; align-items: center; gap: 6px;">
                      <button class="del-btn opacity-0 group-hover:opacity-100 transition-opacity p-1 text-slate-400 hover:text-red-500 rounded" title="Remove Activity" onclick="event.stopPropagation(); deleteDayItem(${legIndex}, ${dayIndex}, 'activityItems', ${i})">×</button>
                      <input type="checkbox" class="activity-checkbox w-4 h-4 accent-emerald-500 cursor-pointer" ${item.done ? 'checked' : ''} onchange="event.stopPropagation(); toggleActivityCompleted(event, ${legIndex}, ${dayIndex}, ${i})">
                      <span class="cost-item-text font-medium text-slate-700 dark:text-slate-200 outline-none" style="${item.done ? 'text-decoration:line-through;opacity:0.6;' : ''}" contenteditable="${isEditMode}" onblur="updateDayItemText({ legIdx: ${legIndex}, dayIdx: ${dayIndex}, category: 'activityItems', itemIdx: ${i}, text: this.innerText })">${split.title}</span>
                    </div>
                    ${locHtml}
                    ${notesHtml}
                  </div>
                  <div class="cost-item-actions flex flex-col items-end gap-1.5 shrink-0">
                    ${getActivityStatusBadgeHtml(item.status, isEditMode ? `event.stopPropagation(); toggleActivityStatus(event, ${legIndex}, ${dayIndex}, ${i});` : '')}
                    ${item.bookingRef ? `<span class="booking-ref text-[10px] font-mono text-slate-500 bg-slate-200 dark:bg-slate-600 px-1.5 py-0.5 rounded">${item.bookingRef}</span>` : ''}
                    ${isEditMode
                      ? `<span class="budget-field budget-field--clickable text-slate-500 hover:text-slate-700 dark:hover:text-slate-300 transition-colors cursor-pointer text-xs font-mono" onclick="event.stopPropagation(); openEditDayActivityModal(${legIndex}, ${dayIndex}, ${i})">⏱️ <span>${item.time || '1 hr'}</span></span>`
                      : `<span class="budget-field text-slate-500 text-xs font-mono">⏱️ <span>${item.time || '1 hr'}</span></span>`
                    }
                    <span class="budget-field text-slate-600 dark:text-slate-400 font-mono text-sm mt-1">$<span class="outline-none" contenteditable="${isEditMode}" onblur="updateDayItemCost(${legIndex}, ${dayIndex}, 'activityItems', ${i}, this.innerText)">${formatCurrency(item.cost || '0', { includeSymbol: false })}</span></span>
                  </div>
              `;
            }).join('')}
            </div>${isEditMode ? `<button class="add-btn" onclick="event.stopPropagation(); addDayItem(${legIndex}, ${dayIndex}, 'activityItems')">+ Add Activity</button>` : ''} <button type="button" class="add-btn" style="background: rgba(13, 148, 136, 0.1); color: #0d9488; border: 1px solid rgba(13, 148, 136, 0.3); margin-left: 0.35rem;" onclick="event.stopPropagation(); if (typeof openScopedAiCoPilot === 'function') openScopedAiCoPilot(${legIndex}, ${dayIndex});" title="Modify this day with AI Co-Pilot">✨ AI Co-Pilot</button>
          </div>

          </div></div>
        </div></div>
      </div>
      `;
    });

    html += `</div>`;
    section.innerHTML = html;
    container.appendChild(section);
  });
  if (typeof renderActivityActionButtons === 'function') renderActivityActionButtons(container);
  if (typeof reObserveLegs === "function") reObserveLegs();
}


function renderActivityActionButtons(root) {
  if (!root) return;
  root.querySelectorAll('.activity-item button[onclick*="openActivityAssignModal"]').forEach(btn => {
    const title = (btn.getAttribute('title') || btn.getAttribute('aria-label') || '').toLowerCase();
    const rawLabel = (btn.textContent || '').trim().toLowerCase();
    const isMove = title.includes('move') || rawLabel === 'move';
    const icon = isMove ? '›' : '📌';
    const label = isMove ? 'Move to another day' : 'Add to day';
    btn.textContent = icon;
    btn.setAttribute('aria-label', label);
    btn.setAttribute('title', label);
    btn.classList.add('activity-action-btn');
  });
}


function buildNav() {
  // Build city filter nav only (leg-nav removed per 6h)
  buildCityNav();
}

const CITY_NAV_SKIP_NAMES = [
  'departure', 'arrival', 'in transit', 'between cities', 'tbc', 'return', 'home', '',
  'start', 'return home', 'trip start', 'trip finish', 'trip return', 'home departure',
  'departure from home', 'flight home', 'travel day'
];

function cleanCityNavLabel(value) {
  if (!value || typeof value !== 'string') return '';
  let cleanValue = String(value || '');
  const commaIdx = cleanValue.indexOf(',');
  if (commaIdx !== -1) {
    cleanValue = cleanValue.slice(0, commaIdx);
  } else {
    const splitMatch = cleanValue.match(/ (—|–|-) /);
    if (splitMatch) {
      cleanValue = cleanValue.slice(0, splitMatch.index);
    }
  }
  return cleanValue
      .replace(/[\u{1F1E6}-\u{1F1FF}]/gu, '')
      .replace(/[\u{1F300}-\u{1F9FF}]/gu, '')
      .replace(/[\u{2600}-\u{26FF}]/gu, '')
      .replace(/[\u{2700}-\u{27BF}]/gu, '')
      .replace(/\p{Emoji}/gu, '')
      .replace(/\s*\([^)]*\)/gu, '')
      .replace(/\s*<[^>]*>/gu, '')
      .replace(/[^\p{L}\p{N}\s'-]/gu, '')
      .trim();
}

function shouldSkipCityNavName(cityName) {
  return CITY_NAV_SKIP_NAMES.includes((cityName || '').trim().toLowerCase());
}

function getCityByName(cityName) {
  if (!cityName || !Array.isArray(citiesData) || citiesData.length === 0) return null;
  const rawStr = String(cityName || '').trim();
  const normalize = (val) => String(val || '')
    .replace(/[\u{1F1E6}-\u{1F1FF}\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}\u{FE0F}]/gu, '')
    .replace(/\s*\(trip start\)/gi, '')
    .replace(/\s*\(trip finish\)/gi, '')
    .replace(/\s*\(trip end\)/gi, '')
    .replace(/\s*\(departure\)/gi, '')
    .replace(/\s*\(return\)/gi, '')
    .replace(/\s*\([^)]*\)/g, '')
    .replace(/[^\w\s-]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim().toLowerCase();

  const target = normalize(rawStr);
  if (!target) return null;

  // 1. Match by exact city id
  const byId = citiesData.find(c => c && (c.id === rawStr || c.id === `city-${target.replace(/\s+/g, '-')}`));
  if (byId) return byId;

  // 2. Exact normalized name match
  const exact = citiesData.find(c => c && normalize(c.name) === target);
  if (exact) return exact;

  // 3. IATA or airport code match (e.g. "DPS" or "Denpasar (DPS)")
  const codeInParens = (rawStr.match(/\(([A-Za-z]{3,4})\)/) || [])[1];
  const searchCode = (codeInParens || (target.length <= 4 ? target : '')).toLowerCase();
  if (searchCode) {
    const codeMatch = citiesData.find(c => c && (
      (c.code && c.code.toLowerCase() === searchCode) ||
      (c.airportCode && c.airportCode.toLowerCase() === searchCode)
    ));
    if (codeMatch) return codeMatch;
  }

  // 4. Check alias dictionary
  if (typeof getCityAliasMatch === 'function') {
    const aliasMatch = getCityAliasMatch(target);
    if (aliasMatch) {
      const cityInTrip = citiesData.find(c => c && c.id === aliasMatch.id || normalize(c.name) === normalize(aliasMatch.name));
      if (cityInTrip) return cityInTrip;
    }
  }

  // 5. Substring matching for targets >= 4 chars (avoiding 3-letter airport code collisions)
  if (target.length >= 4) {
    const substringMatch = citiesData.find(c => {
      if (!c || !c.name) return false;
      const cNorm = normalize(c.name);
      return cNorm && (cNorm.includes(target) || target.includes(cNorm));
    });
    if (substringMatch) return substringMatch;
  }

  // 6. Token matching (significant word tokens >= 4 chars)
  const tokens = target.split(/[\s,/-]+/).filter(t => t.length >= 4);
  for (const token of tokens) {
    const tokenMatch = citiesData.find(c => {
      if (!c || !c.name) return false;
      const cNorm = normalize(c.name);
      const cTokens = cNorm.split(/[\s,/-]+/).filter(ct => ct.length >= 4);
      return cTokens.some(ct => ct === token || ct.startsWith(token) || token.startsWith(ct));
    });
    if (tokenMatch) return tokenMatch;
  }

  return null;
}

function getCityNameForNavId(cityId) {
  if (!cityId || !Array.isArray(citiesData)) return '';
  const city = citiesData.find(c => c.id === cityId);
  return city ? city.name : '';
}

function getTripTimelineYear() {
  if (Array.isArray(journeys)) {
    const datedJourney = journeys.find(j => /^\d{4}-\d{2}-\d{2}$/.test(j.departureDate || j.arrivalDate || j.dayDate || ''));
    if (datedJourney) return Number((datedJourney.departureDate || datedJourney.arrivalDate || datedJourney.dayDate).slice(0, 4));
  }
  return new Date().getFullYear();
}

function getTimelineScore(dateValue, timeValue = '', fallback = Number.MAX_SAFE_INTEGER) {
  if (!dateValue || typeof dateValue !== 'string') return fallback;

  const trimmedDate = dateValue.trim();
  let year;
  let month;
  let day;

  const isoMatch = trimmedDate.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (isoMatch) {
    year = Number(isoMatch[1]);
    month = Number(isoMatch[2]) - 1;
    day = Number(isoMatch[3]);
  } else {
    const shortMatch = trimmedDate.match(/^(\d{1,2})\s+([A-Za-z]{3,})$/);
    if (!shortMatch) return fallback;

    const months = {
      jan: 0, january: 0,
      feb: 1, february: 1,
      mar: 2, march: 2,
      apr: 3, april: 3,
      may: 4,
      jun: 5, june: 5,
      jul: 6, july: 6,
      aug: 7, august: 7,
      sep: 8, sept: 8, september: 8,
      oct: 9, october: 9,
      nov: 10, november: 10,
      dec: 11, december: 11
    };

    const monthKey = shortMatch[2].toLowerCase();
    if (!Object.prototype.hasOwnProperty.call(months, monthKey)) return fallback;

    year = getTripTimelineYear();
    month = months[monthKey];
    day = Number(shortMatch[1]);
  }

  const timeMatch = (timeValue || '').match(/^(\d{1,2}):(\d{2})$/);
  const hours = timeMatch ? Number(timeMatch[1]) : 12;
  const minutes = timeMatch ? Number(timeMatch[2]) : 0;
  return Date.UTC(year, month, day, hours, minutes) / 60000;
}

function getLegDateScore(leg, legIndex) {
  const firstDay = leg?.days?.[0];
  return getTimelineScore(firstDay?.date, '', legIndex * 10000);
}

function addCityOrderCandidate(orderMap, cityName, score, sourceRank = 0, stayWeight = 0) {
  if (shouldSkipCityNavName(cityName)) return;
  const city = getCityByName(cityName);
  if (!city) return;

  const existing = orderMap.get(city.id);
  const candidate = { score, sourceRank, stayWeight };
  if (
      !existing ||
      stayWeight > existing.stayWeight ||
      (stayWeight === existing.stayWeight && score < existing.score) ||
      (stayWeight === existing.stayWeight && score === existing.score && sourceRank < existing.sourceRank)
  ) {
    orderMap.set(city.id, candidate);
  }
}

function addMissingCityOrderCandidate(orderMap, cityName, score, sourceRank = 0, stayWeight = 0) {
  if (shouldSkipCityNavName(cityName)) return;
  const city = getCityByName(cityName);
  if (!city || orderMap.has(city.id)) return;
  orderMap.set(city.id, { score, sourceRank, stayWeight });
}

function getCityStayCandidates(citiesMap) {
  const candidates = [];

  if (Array.isArray(stays)) {
    const cityByIdMap = citiesMap || (Array.isArray(citiesData) ? new Map(citiesData.map(c => [c.id, c.name])) : null);
    stays.forEach(stay => {
      const cityName = stay.city || (cityByIdMap && cityByIdMap.get(stay.cityId)) || getCityNameForNavId(stay.cityId);
      if (!cityName) return;

      const startScore = getTimelineScore(stay.checkIn, '', Number.MAX_SAFE_INTEGER);
      const endScore = getTimelineScore(stay.checkOut, '', startScore);
      const nights = Number(stay.nights) || Math.max(1, Math.round((endScore - startScore) / 1440)) || 1;
      candidates.push({
        cityName,
        score: startScore,
        weight: 1000 + nights,
        sourceRank: 0
      });
    });
  }

  if (Array.isArray(appData)) {
    appData.forEach((leg, legIndex) => {
      let activeCity = '';
      let activeStartScore = 0;
      let activeCount = 0;

      const flush = () => {
        if (!activeCity) return;
        candidates.push({
          cityName: activeCity,
          score: activeStartScore,
          weight: 1,
          sourceRank: 1
        });
      };

      (leg.days || []).forEach((day, dayIndex) => {
        const sameCityStay = day.from && day.to && day.from === day.to && !shouldSkipCityNavName(day.to);
        const dayScore = getTimelineScore(day.date, '', getLegDateScore(leg, legIndex) + dayIndex * 10);

        if (!sameCityStay) {
          flush();
          activeCity = '';
          activeCount = 0;
          return;
        }

        if (activeCity.toLowerCase() !== day.to.toLowerCase()) {
          flush();
          activeCity = day.to;
          activeStartScore = dayScore;
          activeCount = 1;
        } else {
          activeCount++;
        }
      });

      flush();
    });
  }

  return candidates;
}

// Strip country flags and emojis while preserving text and parentheses
function stripEmojiAndFlags(text) {
  if (!text || typeof text !== 'string') return '';
  return text
    .replace(/[\u{1F1E6}-\u{1F1FF}]/gu, '')
    .replace(/\p{Extended_Pictographic}/gu, '')
    .replace(/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}\u{FE0F}]/gu, '')
    .trim();
}

// Extract primary city name from a leg, handling route indicators and fallbacks
function getLegPrimaryCityName(leg) {
  if (!leg) return '';
  let raw = '';
  if (typeof leg.label === 'string' && leg.label.trim()) {
    raw = leg.label.trim();
  } else if (leg.cityId) {
    const cData = (typeof citiesData !== 'undefined' && Array.isArray(citiesData)) ? citiesData : [];
    const found = cData.find(c => c && (c.id === leg.cityId || c.id === `city-${leg.cityId}` || `city-${c.id}` === leg.cityId));
    if (found && found.name) {
      raw = found.name;
    } else {
      raw = String(leg.cityId).replace(/^(city|leg)-/, '');
    }
  } else if (Array.isArray(leg.days) && leg.days.length > 0 && leg.days[0]) {
    raw = leg.days[0].to || leg.days[0].from || '';
  }

  // Strip flight route indicators (e.g. "BNE -> TPE", "Brisbane → Taipei", "BNE to TPE")
  if (/(\s*(?:->|→|-->|=>|\bto\b)\s*)/i.test(raw)) {
    const parts = raw.split(/\s*(?:->|→|-->|=>|\bto\b)\s*/i);
    if (parts.length > 1 && parts[parts.length - 1].trim()) {
      raw = parts[parts.length - 1].trim();
    }
  }

  let cleaned = (typeof cleanCityNavLabel === 'function') ? cleanCityNavLabel(raw) : raw;
  if (!cleaned && leg.cityId) {
    const cData = (typeof citiesData !== 'undefined' && Array.isArray(citiesData)) ? citiesData : [];
    const found = cData.find(c => c && (c.id === leg.cityId || c.id === `city-${leg.cityId}` || `city-${c.id}` === leg.cityId));
    if (found && found.name) {
      cleaned = (typeof cleanCityNavLabel === 'function') ? cleanCityNavLabel(found.name) : found.name;
    } else {
      cleaned = String(leg.cityId).replace(/^(city|leg)-/, '');
    }
  }
  if (!cleaned && Array.isArray(leg.days) && leg.days.length > 0 && leg.days[0]) {
    const fallbackDayCity = leg.days[0].to || leg.days[0].from || '';
    cleaned = (typeof cleanCityNavLabel === 'function') ? cleanCityNavLabel(fallbackDayCity) : fallbackDayCity;
  }
  return (cleaned || '').trim();
}

// Format navigation display label with visit numbering or preserved custom descriptors
function formatLegNavLabel(leg, cityName, currentVisit, totalVisits) {
  const cleanLabel = stripEmojiAndFlags(leg.label || '');
  if (totalVisits > 1) {
    const hasCustomDescriptor = cleanLabel && (
      /\(\d+\)$/.test(cleanLabel) ||
      /\([^)]+\)/.test(cleanLabel) ||
      (cleanLabel.toLowerCase() !== cityName.toLowerCase() && cleanLabel.length > cityName.length)
    );
    if (hasCustomDescriptor) {
      return cleanLabel;
    }
    return `${cityName} (${currentVisit})`;
  } else {
    // totalVisits === 1
    const hasNonNumericCustomDescriptor = cleanLabel && (
      /\([^\d)]+\)/.test(cleanLabel) ||
      (cleanLabel.toLowerCase() !== cityName.toLowerCase() && cleanLabel.length > cityName.length)
    );
    if (hasNonNumericCustomDescriptor) {
      return cleanLabel;
    }
    return cityName;
  }
}

// Extract daytime excursion blips from a leg's days
function extractDayTripBlips(leg, legIndex) {
  if (!leg || !Array.isArray(leg.days) || leg.days.length === 0) return [];
  const blips = [];
  const seenForLeg = new Set();
  const legId = leg.id || `leg-${legIndex}`;

  leg.days.forEach((day, dayIndex) => {
    if (!day) return;
    let destinationCity = '';

    // a) day.dayTrip (string, e.g. "Venice")
    if (typeof day.dayTrip === 'string' && day.dayTrip.trim()) {
      destinationCity = day.dayTrip.trim();
    }

    // b) day.isDayTrip === true (use day.to or day.title)
    if (!destinationCity && day.isDayTrip) {
      destinationCity = (day.to || day.title || '').trim();
    }

    // c) Any activity inside day.activities, day.items, or day.activityItems
    if (!destinationCity) {
      const activities = [
        ...(Array.isArray(day.activityItems) ? day.activityItems : []),
        ...(Array.isArray(day.activities) ? day.activities : []),
        ...(Array.isArray(day.items) ? day.items : [])
      ];

      for (const act of activities) {
        if (!act) continue;
        const text = typeof act === 'string' ? act : (act.text || act.title || act.name || act.desc || '');
        const dayTripMatch = text.match(/day\s*trip\s*(?:to\s*)?([a-zA-Z\s]+)/i);

        if (dayTripMatch && dayTripMatch[1]) {
          destinationCity = dayTripMatch[1].trim();
          break;
        } else if (act.category === 'daytrip' || act.isDayTrip) {
          destinationCity = (act.cityName || act.to || act.destination || text).trim();
          break;
        }
      }
    }

    if (destinationCity) {
      const cleaned = (typeof cleanCityNavLabel === 'function')
        ? cleanCityNavLabel(destinationCity)
        : destinationCity;
      const finalCity = cleaned || destinationCity;
      const key = `${dayIndex}-${finalCity.toLowerCase()}`;
      if (!seenForLeg.has(key)) {
        seenForLeg.add(key);
        blips.push({
          type: 'daytrip-blip',
          parentLegId: legId,
          parentLegIndex: legIndex,
          dayIndex,
          cityName: finalCity,
          displayLabel: `↳ ${finalCity}`,
          colour: leg.colour || '#0ea5e9',
          day
        });
      }
    }
  });

  return blips;
}

/**
 * Generates a 1:1 chronological leg sequence for itinerary navigation.
 * Each overnight leg in appData maps to a distinct item in travel order,
 * with repeat visits cleanly numbered and daytime excursions inserted as inline blips.
 *
 * @param {Array} [customAppData] - Optional itinerary array (defaults to global appData)
 * @returns {Array<Object>} 1:1 sequence of leg and daytrip-blip navigation items
 */
function getChronologicalLegSequence(customAppData) {
  const targetLegs = Array.isArray(customAppData)
    ? customAppData
    : ((typeof appData !== 'undefined' && Array.isArray(appData)) ? appData : []);

  if (!Array.isArray(targetLegs) || targetLegs.length === 0) {
    return [];
  }

  // 1. Count total overnight occurrences for each normalized city name
  const cityVisitCounts = new Map();
  targetLegs.forEach(leg => {
    const cName = getLegPrimaryCityName(leg);
    if (cName) {
      const key = cName.toLowerCase();
      cityVisitCounts.set(key, (cityVisitCounts.get(key) || 0) + 1);
    }
  });

  // 2. Build 1:1 navigation sequence with visit numbering and inline day-trip blips
  const visitTracker = new Map();
  const sequence = [];

  targetLegs.forEach((leg, legIndex) => {
    const cityName = getLegPrimaryCityName(leg);
    const key = cityName.toLowerCase();
    const totalVisits = cityVisitCounts.get(key) || 1;
    const currentVisit = (visitTracker.get(key) || 0) + 1;
    visitTracker.set(key, currentVisit);

    const legId = leg.id || `leg-${legIndex}`;
    const displayLabel = formatLegNavLabel(leg, cityName, currentVisit, totalVisits);
    const flag = (typeof getCityFlagHTML === 'function') ? getCityFlagHTML(cityName) : '';
    const cityObj = (typeof getCityByName === 'function') ? getCityByName(cityName) : null;
    const cityId = leg.cityId || cityObj?.id || legId;

    // Main leg entry
    sequence.push({
      type: 'leg',
      legId,
      cityId,
      legIndex,
      cityName,
      displayLabel,
      flag,
      colour: leg.colour || '#0ea5e9',
      isStart: legIndex === 0,
      isFinish: legIndex === targetLegs.length - 1,
      leg
    });

    // Inline daytime excursion blips immediately following parent leg
    const dayTripBlips = extractDayTripBlips(leg, legIndex);
    dayTripBlips.forEach(blip => {
      sequence.push(blip);
    });
  });

  return sequence;
}

if (typeof window !== 'undefined') {
  window.getChronologicalLegSequence = getChronologicalLegSequence;
}

// Get cities in travel order based on trip legs
function getCitiesInTravelOrder() {
  if (!Array.isArray(appData) || appData.length === 0) {
    return citiesData;
  }

  const orderMap = new Map();

  appData.forEach((leg, legIndex) => {
    const legBaseScore = getLegDateScore(leg, legIndex);
    const labelCity = cleanCityNavLabel(leg.label);
    const labelAlreadyInDayRoute = labelCity && (leg.days || []).some(day =>
        (day.from && day.from.toLowerCase() === labelCity.toLowerCase()) ||
        (day.to && day.to.toLowerCase() === labelCity.toLowerCase())
    );
    if (labelCity && !shouldSkipCityNavName(labelCity) && !labelAlreadyInDayRoute) {
      addCityOrderCandidate(orderMap, labelCity, legBaseScore + 0.5, 2, 10);
    }

    (leg.days || []).forEach((day, dayIndex) => {
      const dayScore = getTimelineScore(day.date, '', legBaseScore + dayIndex * 10);
      const fromScore = (legIndex === 0 && dayIndex === 0) ? dayScore - 1 : dayScore;
      addCityOrderCandidate(orderMap, day.from, fromScore, 3, 1);
      addCityOrderCandidate(orderMap, day.to, dayScore + 1, 4, 1);
    });
  });

  if (Array.isArray(journeys)) {
    journeys.forEach((journey, journeyIndex) => {
      // Use a score that keeps them in chronological order
      // We use a high base score but adjusted by timeline
      const departureScore = getTimelineScore(journey.departureDate || journey.dayDate, journey.departureTime, Number.MAX_SAFE_INTEGER - 20000 + journeyIndex);
      const arrivalScore = getTimelineScore(journey.arrivalDate || journey.dayDate || journey.departureDate, journey.arrivalTime, departureScore + 1);

      addMissingCityOrderCandidate(orderMap, journey.fromLocation, departureScore, 5, 2);
      addMissingCityOrderCandidate(orderMap, journey.toLocation, arrivalScore, 6, 2);
    });
  }

  getCityStayCandidates().forEach(candidate => {
    addCityOrderCandidate(orderMap, candidate.cityName, candidate.score, candidate.sourceRank, candidate.weight);
  });

  return citiesData
      .map((city, fallbackIndex) => {
        let order = orderMap.get(city.id);
        
        // If no direct order found, give it a score based on its index
        if (!order) {
          order = { score: Number.MAX_SAFE_INTEGER - 1000 + fallbackIndex, sourceRank: 99 };
        }
        
        return { city, order };
      })
      .sort((a, b) => {
        if (a.order.score !== b.order.score) return a.order.score - b.order.score;
        if (a.order.sourceRank !== b.order.sourceRank) return a.order.sourceRank - b.order.sourceRank;
        return a.city.name.localeCompare(b.city.name);
      })
      .map(entry => entry.city);
}

function scrollToElementWithNavOffset(el) {
  if (!el) return false;
  el.classList.remove('collapsed');
  const navHeight = document.querySelector('.app-tabs-nav')?.offsetHeight || 56;
  const cityNavHeight = document.querySelector('.city-nav')?.offsetHeight || 56;
  const offset = navHeight + cityNavHeight + 20;
  const elTop = el.getBoundingClientRect().top + window.scrollY;
  window.scrollTo({
    top: elTop - offset,
    behavior: 'smooth'
  });
  return true;
}

function findCompactCitySlideIndex(cityId, cityName) {
  const cityIdNorm = String(cityId || '').trim().toLowerCase();
  const citySlug = cityIdNorm.replace(/^(city|leg)-/, '');
  const cityNameNorm = String(cityName || '').trim().toLowerCase();

  const domSlides = Array.from(document.querySelectorAll('.compact-city-swipe-pager .compact-city-slide[data-slide-index]'));
  if (domSlides.length > 0) {
    const exactLeg = domSlides.find(slide => {
      const legId = String(slide.dataset.legId || '').trim().toLowerCase();
      const legSlug = legId.replace(/^(city|leg)-/, '');
      return cityIdNorm && (legId === cityIdNorm || (citySlug && legSlug === citySlug));
    });
    if (exactLeg) return Number(exactLeg.dataset.slideIndex || -1);

    const direct = domSlides.find(slide => {
      const sid = String(slide.dataset.cityId || '').trim().toLowerCase();
      const legId = String(slide.dataset.legId || '').trim().toLowerCase();
      const legSlug = legId.replace(/^(city|leg)-/, '');
      return (cityIdNorm && (sid === cityIdNorm || legId === cityIdNorm || (citySlug && (sid.replace(/^(city|leg)-/, '') === citySlug || legSlug === citySlug))))
        || (cityNameNorm && legId.includes(cityNameNorm));
    });
    if (direct) return Number(direct.dataset.slideIndex || -1);
  }

  if (!Array.isArray(appData) || appData.length === 0) return -1;

  for (let i = 0; i < appData.length; i++) {
    const leg = appData[i];
    if (!leg) continue;

    const legId = String(leg.id || '').trim().toLowerCase();
    const legSlug = legId.replace(/^(city|leg)-/, '');
    const legCityId = String(leg.cityId || '').trim().toLowerCase();
    const legLabel = cleanCityNavLabel(leg.label || '').toLowerCase();

    if (cityIdNorm && (legId === cityIdNorm || legCityId === cityIdNorm || (citySlug && legSlug === citySlug))) {
      return i;
    }

    if (cityNameNorm && (legLabel === cityNameNorm || (citySlug && legLabel.includes(citySlug)))) {
      return i;
    }

    if (cityNameNorm && Array.isArray(leg.days) && leg.days.some(day =>
        (day.from && day.from.toLowerCase() === cityNameNorm) ||
        (day.to && day.to.toLowerCase() === cityNameNorm)
    )) {
      return i;
    }
  }

  return -1;
}

function resolveCityNavButtonForLeg(leg) {
  const nav = document.getElementById('cityNav');
  if (!nav || !leg) return null;
  const buttons = Array.from(nav.querySelectorAll('.city-nav-btn[data-city], .city-nav-btn[data-leg-id]'));
  if (buttons.length === 0) return null;

  const legIdRaw = String(leg.id || '').trim();
  const legId = legIdRaw.toLowerCase();
  const legSlug = legId.replace(/^(city|leg)-/, '');
  const legCityId = String(leg.cityId || '').trim().toLowerCase();
  const legLabel = cleanCityNavLabel(leg.label || '').toLowerCase();

  // 1. Direct match on data-leg-id
  let btn = buttons.find(b => String(b.dataset.legId || '').toLowerCase() === legId);
  if (btn) return btn;

  // 2. Direct match on data-city
  btn = buttons.find(b => {
    const cityId = String(b.dataset.city || '').trim().toLowerCase();
    const citySlug = cityId.replace(/^(city|leg)-/, '');
    return cityId && (
      cityId === legId ||
      cityId === legCityId ||
      (legSlug && citySlug === legSlug) ||
      `city-${cityId}` === legId
    );
  });
  if (btn) return btn;

  if (typeof getCityByName === 'function' && legLabel) {
    const matched = getCityByName(legLabel);
    if (matched && matched.id) {
      btn = buttons.find(b => b.dataset.city === matched.id || b.dataset.legId === matched.id);
      if (btn) return btn;
    }
  }

  if (legLabel) {
    btn = buttons.find(b => {
      const cityId = String(b.dataset.city || '').trim();
      const city = (Array.isArray(citiesData) ? citiesData.find(c => c.id === cityId) : null);
      if (!city) return false;
      const cName = cleanCityNavLabel(city.name || '').toLowerCase();
      const cSlug = String(city.id || '').toLowerCase().replace(/^city-/, '');
      return cName === legLabel || (cSlug && legLabel.includes(cSlug));
    });
    if (btn) return btn;
  }

  if (typeof getCityByName === 'function' && Array.isArray(leg.days) && leg.days[0]) {
    const firstDay = leg.days[0];
    const dayCity = getCityByName(firstDay.to || '') || getCityByName(firstDay.from || '');
    if (dayCity && dayCity.id) {
      btn = buttons.find(b => b.dataset.city === dayCity.id || b.dataset.legId === dayCity.id);
      if (btn) return btn;
    }
  }

  return btn || null;
}

function updateCityNavActiveState(activeLegId = null) {
  const nav = document.getElementById('cityNav');
  if (!nav) return;

  if (!activeLegId) {
    const navHeight = (document.querySelector('.app-tabs-nav')?.offsetHeight || 56) +
                      (document.querySelector('.city-nav')?.offsetHeight || 56) + 30;
    const legElements = Array.from(document.querySelectorAll('.compact-desktop-leg.leg, .itinerary-timeline .leg, [id^="leg-"]'))
      .filter(el => el.id && el.id.startsWith('leg-'));

    if (legElements.length > 0) {
      for (let i = 0; i < legElements.length; i++) {
        const el = legElements[i];
        const rect = el.getBoundingClientRect();
        if (rect.bottom >= navHeight) {
          activeLegId = el.id.replace(/^leg-/, '');
          break;
        }
      }
      if (!activeLegId && legElements.length > 0) {
        activeLegId = legElements[0].id.replace(/^leg-/, '');
      }
    }
  }

  if (!activeLegId) return;

  const btn = nav.querySelector(`.city-nav-btn[data-leg-id="${activeLegId}"]`) ||
              nav.querySelector(`.city-nav-btn[data-city="${activeLegId}"]`);
  if (!btn) return;

  const allBtns = Array.from(nav.querySelectorAll('.city-nav-btn'));
  const activeIdx = allBtns.indexOf(btn);
  allBtns.forEach((b, idx) => {
    const isAllOrAdd = b.dataset.city === 'all' || b.classList.contains('city-nav-add-btn');
    b.classList.toggle('active', b === btn);
    b.classList.toggle('is-visited', !isAllOrAdd && activeIdx > 0 && idx < activeIdx);
  });

  if (typeof updateCityNavPullHandle === 'function') {
    updateCityNavPullHandle();
  }

  const navList = nav.querySelector('.city-nav-list');
  if (navList) {
    if (typeof scrollChildIntoHorizontalView === 'function') {
      scrollChildIntoHorizontalView(navList, btn, { behavior: 'smooth', align: 'center' });
    } else {
      navList.scrollTo({
        left: Math.max(0, btn.offsetLeft - navList.offsetLeft - (navList.clientWidth - btn.offsetWidth) / 2),
        behavior: 'smooth'
      });
    }
  }
}

function syncCityNavHighlightToLeg(leg) {
  const nav = document.getElementById('cityNav');
  if (!nav || !leg) return;
  const legId = String(leg.id || '');
  let btn = legId ? (nav.querySelector(`.city-nav-btn[data-leg-id="${legId}"]`) || nav.querySelector(`.city-nav-btn[data-city="${legId}"]`)) : null;
  if (!btn) {
    btn = resolveCityNavButtonForLeg(leg);
  }
  if (!btn) return;

  const allBtns = Array.from(nav.querySelectorAll('.city-nav-btn'));
  const activeIdx = allBtns.indexOf(btn);
  allBtns.forEach((b, idx) => {
    const isAllOrAdd = b.dataset.city === 'all' || b.classList.contains('city-nav-add-btn');
    b.classList.toggle('active', b === btn);
    b.classList.toggle('is-visited', !isAllOrAdd && activeIdx > 0 && idx < activeIdx);
  });

  if (typeof updateCityNavPullHandle === 'function') {
    updateCityNavPullHandle();
  }

  const navList = nav.querySelector('.city-nav-list');
  if (!navList) return;
  if (typeof scrollChildIntoHorizontalView === 'function') {
    scrollChildIntoHorizontalView(navList, btn, { behavior: 'smooth', align: 'center' });
  } else {
    navList.scrollTo({
      left: Math.max(0, btn.offsetLeft - navList.offsetLeft - (navList.clientWidth - btn.offsetWidth) / 2),
      behavior: 'smooth'
    });
  }
}

function setupCompactCityNavSync(root = document) {
  const pager = root.querySelector('.compact-city-swipe-pager[data-role="mobile-swipe-pager"]');
  if (!pager || pager.__cityNavSyncAttached) return;
  pager.__cityNavSyncAttached = true;

  const carousel = pager.querySelector('[data-role="mobile-swipe-carousel"]');
  const slides = Array.from(pager.querySelectorAll('.compact-city-slide[data-slide-index]'));
  if (!carousel || slides.length === 0) return;

  const syncByIndex = index => {
    const safe = Math.max(0, Math.min(slides.length - 1, Number(index) || 0));
    pager.dataset.activeIndex = String(safe);
    if (typeof setMobilePagerActiveIndex === 'function') {
      setMobilePagerActiveIndex(pager.dataset.pagerKey || 'compact-city-swipe', safe);
    }
    slides.forEach((s, idx) => {
      s.classList.toggle('is-active', idx === safe);
    });
    const slide = slides[safe];
    if (!slide) return;
    const slideLegId = String(slide.dataset.legId || '').trim();
    if (!Array.isArray(appData)) return;
    const targetLeg = appData.find(l => String(l.id || '') === slideLegId) || null;
    if (targetLeg) {
      syncCityNavHighlightToLeg(targetLeg);
      const stickyHeader = root.querySelector('#compactActiveCityHeader') || document.getElementById('compactActiveCityHeader');
      const slideHeader = slide.querySelector('.compact-leg-header');
      if (stickyHeader && slideHeader) {
        stickyHeader.style.background = slideHeader.style.background || targetLeg.colour || '#0ea5e9';
        stickyHeader.innerHTML = slideHeader.innerHTML;
      }
    } else if (slideLegId) {
      updateCityNavActiveState(slideLegId);
    }
    if (typeof syncItineraryMobileHeightContainment === 'function') {
      syncItineraryMobileHeightContainment(root);
    }
  };

  pager.__syncCityByIndex = syncByIndex;

  syncByIndex(Number(pager.dataset.activeIndex || 0));

  let syncScrollFrame = 0;
  carousel.addEventListener('scroll', () => {
    const hasHorizontalSlides = slides.some((s, i) => i > 0 && s.offsetLeft > slides[0].offsetLeft);
    if (!hasHorizontalSlides) return;
    if (syncScrollFrame) cancelAnimationFrame(syncScrollFrame);
    syncScrollFrame = requestAnimationFrame(() => {
      const center = carousel.scrollLeft + carousel.clientWidth / 2;
      let bestIndex = 0;
      let bestDist = Number.POSITIVE_INFINITY;
      slides.forEach((slide, idx) => {
        const slideCenter = slide.offsetLeft + slide.offsetWidth / 2;
        const dist = Math.abs(slideCenter - center);
        if (dist < bestDist) {
          bestDist = dist;
          bestIndex = idx;
        }
      });
      syncByIndex(bestIndex);
    });
  }, { passive: true });

  const observer = new IntersectionObserver(entries => {
    const hasHorizontalSlides = slides.some((s, i) => i > 0 && s.offsetLeft > slides[0].offsetLeft);
    if (!hasHorizontalSlides) return;
    const visible = entries.filter(e => e.isIntersecting).sort((a, b) => b.intersectionRatio - a.intersectionRatio)[0];
    if (!visible) return;
    const idx = Number(visible.target.dataset.slideIndex || 0);
    if (!Number.isNaN(idx)) syncByIndex(idx);
  }, { root: carousel, threshold: [0.15, 0.35, 0.6] });

  slides.forEach(slide => observer.observe(slide));
  pager.__cityNavSyncObserver = observer;
}

function scrollToCompactCitySlide(cityId, cityName) {
  const slideIndex = findCompactCitySlideIndex(cityId, cityName);
  if (slideIndex < 0) return false;

  const pager = document.querySelector('.compact-city-swipe-pager[data-role="mobile-swipe-pager"]');
  if (!pager) return false;

  const carousel = pager.querySelector('[data-role="mobile-swipe-carousel"]');
  const slides = Array.from(pager.querySelectorAll('.compact-city-slide[data-slide-index]'));
  const slide = slides[slideIndex] || document.querySelector(`.compact-city-swipe-pager .compact-city-slide[data-slide-index="${slideIndex}"]`);
  if (!slide) return false;

  if (typeof pager.__mobileSwipeSetActive === 'function') {
    pager.__mobileSwipeSetActive(slideIndex);
  }
  if (typeof pager.__syncCityByIndex === 'function') {
    pager.__syncCityByIndex(slideIndex);
  } else {
    slides.forEach((s, idx) => {
      s.classList.toggle('is-active', idx === slideIndex);
    });
    const slideLegId = String(slide.dataset.legId || '').trim();
    const targetLeg = Array.isArray(appData) ? appData.find(l => String(l.id || '') === slideLegId) : null;
    if (targetLeg) {
      syncCityNavHighlightToLeg(targetLeg);
      const stickyHeader = document.getElementById('compactActiveCityHeader');
      const slideHeader = slide.querySelector('.compact-leg-header');
      if (stickyHeader && slideHeader) {
        stickyHeader.style.background = slideHeader.style.background || targetLeg.colour || '#0ea5e9';
        stickyHeader.innerHTML = slideHeader.innerHTML;
      }
    }
  }

  const hasHorizontalSlides = slides.some((s, i) => i > 0 && s.offsetLeft > slides[0].offsetLeft);
  if (hasHorizontalSlides) {
    if (typeof scrollChildIntoHorizontalView === 'function') {
      scrollChildIntoHorizontalView(carousel, slide, { behavior: 'smooth', align: 'start' });
    } else if (carousel) {
      carousel.scrollTo({
        left: Math.max(0, slide.offsetLeft - carousel.offsetLeft),
        behavior: 'smooth'
      });
    }
  }

  pager.dataset.activeIndex = String(slideIndex);
  if (typeof setMobilePagerActiveIndex === 'function') {
    setMobilePagerActiveIndex(pager.dataset.pagerKey || 'compact-city-swipe', slideIndex);
  }

  const chips = Array.from(pager.querySelectorAll('.mobile-swipe-chip'));
  chips.forEach((chip, idx) => {
    const active = idx === slideIndex;
    chip.classList.toggle('active', active);
    chip.setAttribute('aria-selected', active ? 'true' : 'false');
    chip.setAttribute('aria-current', active ? 'true' : 'false');
  });

  if (typeof syncItineraryMobileHeightContainment === 'function') {
    syncItineraryMobileHeightContainment(pager.closest('#tab-itinerary') || document);
  }

  if (typeof window !== 'undefined' && window.scrollY > 0) {
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  return true;
}

function getLegElement(leg) {
  if (!leg) return null;
  return document.getElementById('leg-' + leg.id);
}


function findLegForJourneyCity(cityId, cityName) {
  if (!Array.isArray(journeys) || journeys.length === 0) return null;
  if (!Array.isArray(appData) || appData.length === 0) return null;

  const matching = [];
  const jLen = journeys.length;
  for (let i = 0; i < jLen; i++) {
    const j = journeys[i];
    if (!j) continue;
    if (
      j.fromCityId === cityId ||
      j.toCityId === cityId ||
      (cityName && (j.fromLocation === cityName || j.toLocation === cityName))
    ) {
      const score = getTimelineScore(
        j.arrivalDate || j.departureDate || j.dayDate,
        j.arrivalTime || j.departureTime,
        Number.MAX_SAFE_INTEGER
      );
      matching.push({ journey: j, score });
    }
  }

  const mLen = matching.length;
  if (mLen === 0) return null;

  if (mLen > 1) {
    matching.sort((a, b) => a.score - b.score);
  }

  const aLen = appData.length;
  let legById = null;
  let legByDayKey = null;

  for (let i = 0; i < mLen; i++) {
    const journey = matching[i].journey;

    if (journey.legId) {
      if (!legById) {
        legById = new Map();
        for (let l = 0; l < aLen; l++) {
          const leg = appData[l];
          if (leg && leg.id) legById.set(leg.id, leg);
        }
      }
      if (legById.has(journey.legId)) return legById.get(journey.legId);
    }

    const targetDate = (journey.toCityId === cityId || journey.toLocation === cityName)
        ? (journey.arrivalDate || journey.dayDate || journey.departureDate)
        : (journey.departureDate || journey.dayDate || journey.arrivalDate);

    if (targetDate) {
      const targetScore = getTimelineScore(targetDate, '', null);
      if (targetScore !== null) {
        const targetDayKey = Math.floor(targetScore / 1440);

        if (!legByDayKey) {
          legByDayKey = new Map();
          for (let l = 0; l < aLen; l++) {
            const leg = appData[l];
            if (leg && leg.days) {
              const days = leg.days;
              const dLen = days.length;
              for (let d = 0; d < dLen; d++) {
                const day = days[d];
                if (day && day.date) {
                  const dayScore = getTimelineScore(day.date, '', null);
                  if (dayScore !== null) {
                    const k = Math.floor(dayScore / 1440);
                    if (!legByDayKey.has(k)) legByDayKey.set(k, leg);
                  }
                }
              }
            }
          }
        }

        if (legByDayKey.has(targetDayKey)) {
          return legByDayKey.get(targetDayKey);
        }
      }
    }
  }

  return null;
}

// Active city filter - 'all' or city ID (access via window.currentCityFilter for cross-module access)
function buildCityNav() {
  const nav = document.getElementById('cityNav');
  if (!nav) return;
  const navList = nav.querySelector('.city-nav-list') || nav;
  if (!navList) return;
  const safeEscape = (typeof escapeHtmlText === 'function') ? escapeHtmlText : (str => String(str || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;'));
  const filter = window.currentCityFilter || 'all';
  const currentTripPosition = typeof getCurrentTripPosition === 'function'
    ? getCurrentTripPosition()
    : null;
  const currentDayLabel = currentTripPosition
    ? [
        'Today',
        currentTripPosition.day?.day || '',
        typeof formatTripDateForDisplay === 'function'
          ? formatTripDateForDisplay(currentTripPosition.day?.date || '')
          : (currentTripPosition.day?.date || '')
      ].filter(Boolean).join(' · ')
    : '';

  // Leading button: 🏙️ All
  navList.innerHTML = `
    <button class="city-nav-btn px-2.5 py-1 rounded-full border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-medium text-slate-600 dark:text-slate-300 whitespace-nowrap transition-colors hover:bg-slate-50 dark:hover:bg-slate-700 [&.active]:bg-teal-600 [&.active]:text-white [&.active]:border-teal-600 dark:[&.active]:bg-teal-700 ${filter === 'all' ? 'active' : ''}" data-city="all" onclick="selectCityFilter('all', this)">
      <span>🏙️ All</span>
    </button>
  `;

  // Obtain the 1:1 chronological sequence
  const sequence = typeof getChronologicalLegSequence === 'function'
    ? getChronologicalLegSequence()
    : [];

  if (sequence.length > 0) {
    sequence.forEach(item => {
      if (item.type === 'leg') {
        const btn = document.createElement('button');

        const matchedCity = (typeof getCityByName === 'function') ? getCityByName(item.cityName) : null;
        const cityEntityId = item.leg?.cityId || (matchedCity && matchedCity.id) || '';
        const filterSlug = String(filter || '').replace(/^(city|leg)-/, '').toLowerCase();
        const legSlug = String(item.legId || '').replace(/^(city|leg)-/, '').toLowerCase();

        const isActive = filter === item.legId ||
          (cityEntityId && filter === cityEntityId) ||
          (filter && (
            filter.toLowerCase() === String(item.cityName || '').toLowerCase() ||
            (filterSlug && filterSlug === legSlug)
          ));

        const effectiveCityAttr = (cityEntityId && (filter === cityEntityId || !String(item.legId).startsWith('city-')))
          ? cityEntityId
          : item.legId;

        btn.setAttribute('data-city', effectiveCityAttr);
        btn.setAttribute('data-leg-id', item.legId);
        btn.setAttribute('data-city-name', item.cityName);
        if (cityEntityId) {
          btn.setAttribute('data-canonical-city-id', cityEntityId);
        }

        btn.className = 'city-nav-btn px-2.5 py-1 rounded-full border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-medium text-slate-600 dark:text-slate-300 whitespace-nowrap transition-colors hover:bg-slate-50 dark:hover:bg-slate-700 [&.active]:bg-teal-600 [&.active]:text-white [&.active]:border-teal-600 dark:[&.active]:bg-teal-700' + (isActive ? ' active' : '');
        btn.style.borderLeft = `3px solid ${item.colour || '#0ea5e9'}`;

        const isTodayTarget = currentTripPosition && (
          currentTripPosition.leg?.id === item.legId ||
          currentTripPosition.cityId === item.legId ||
          (cityEntityId && currentTripPosition.cityId === cityEntityId) ||
          (currentTripPosition.cityName && currentTripPosition.cityName.toLowerCase() === item.cityName.toLowerCase())
        );

        const currentDayHtml = isTodayTarget && currentDayLabel
          ? `<span class="city-nav-current-day">${safeEscape(currentDayLabel)}</span>`
          : '';
        const flagHtml = item.flag || (typeof getCityFlagHTML === 'function' ? getCityFlagHTML(item.cityName) : '');
        const flagPrefix = flagHtml ? `${flagHtml} ` : '';
        btn.innerHTML = `<span class="city-nav-content"><span class="city-nav-city-line">${flagPrefix}${safeEscape(item.displayLabel)}</span>${currentDayHtml}</span>`;

        btn.onclick = () => selectCityFilter(item.legId, btn);
        navList.appendChild(btn);
      } else if (item.type === 'daytrip-blip') {
        const btn = document.createElement('button');
        btn.setAttribute('data-role', 'daytrip-blip');
        btn.setAttribute('data-parent-leg-id', item.parentLegId);
        btn.setAttribute('data-parent-leg-index', item.parentLegIndex !== undefined ? item.parentLegIndex : '');
        btn.setAttribute('data-day-index', item.dayIndex);
        btn.setAttribute('data-city-name', item.cityName);
        btn.setAttribute('title', `Day trip to ${item.cityName}`);

        btn.className = 'city-nav-btn city-nav-blip-btn px-2 py-0.5 rounded-full border border-dashed border-teal-400/80 dark:border-teal-500/80 bg-teal-50/50 dark:bg-teal-950/40 text-[0.7rem] font-normal text-teal-800 dark:text-teal-200 whitespace-nowrap transition-colors hover:bg-teal-100 dark:hover:bg-teal-900/60 [&.active]:bg-teal-600 [&.active]:text-white [&.active]:border-teal-600 dark:[&.active]:bg-teal-700';

        btn.innerHTML = `<span class="city-nav-content"><span class="city-nav-city-line">↳ ${safeEscape(item.cityName)}</span></span>`;
        btn.onclick = () => scrollToDayCard(item.parentLegId, item.parentLegIndex, item.dayIndex, btn);
        navList.appendChild(btn);
      }
    });
  } else {
    // Fallback if no legs exist yet but citiesData exists
    const citiesInOrder = typeof getCitiesInTravelOrder === 'function'
      ? getCitiesInTravelOrder().filter(c => !c.isTransit && !c.name.includes('Cruise Ship') && !c.name.includes('Start') && !c.name.includes('Return Home'))
      : [];

    citiesInOrder.forEach(city => {
      const btn = document.createElement('button');
      btn.setAttribute('data-city', city.id);
      btn.setAttribute('data-city-name', city.name);
      btn.onclick = () => selectCityFilter(city.id, btn);

      const color = city.colour || '#2C3E50';
      btn.className = 'city-nav-btn px-2.5 py-1 rounded-full border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-medium text-slate-600 dark:text-slate-300 whitespace-nowrap transition-colors hover:bg-slate-50 dark:hover:bg-slate-700 [&.active]:bg-teal-600 [&.active]:text-white [&.active]:border-teal-600 dark:[&.active]:bg-teal-700' + (filter === city.id ? ' active' : '');
      btn.style.borderLeft = `3px solid ${color}`;

      const flagHtml = typeof getCityFlagHTML === 'function' ? getCityFlagHTML(city.name) : '<span class="city-flag">&#128205;</span>';
      btn.innerHTML = `<span class="city-nav-content"><span class="city-nav-city-line">${flagHtml} ${city.name}</span></span>`;
      navList.appendChild(btn);
    });
  }

  // Trailing button: ➕ City
  const addCityBtn = document.createElement('button');
  addCityBtn.className = 'city-nav-btn city-nav-add-btn px-2.5 py-1 rounded-full border border-dashed border-teal-500/80 dark:border-teal-400/80 bg-teal-50 dark:bg-teal-950 text-xs font-semibold text-teal-700 dark:text-teal-300 whitespace-nowrap transition-colors hover:bg-teal-100 dark:hover:bg-teal-900 active:scale-95 flex items-center gap-1 shrink-0';
  addCityBtn.setAttribute('title', 'Add a new city or destination');
  addCityBtn.onclick = () => {
    if (typeof openCityDialog === 'function') openCityDialog();
  };
  addCityBtn.innerHTML = '<span>➕</span> <span>City</span>';
  navList.appendChild(addCityBtn);

  updateCityNavOverflowCue(nav, navList);
  if (typeof updateCityNavPullHandle === 'function') {
    updateCityNavPullHandle();
  }
  if (!nav.dataset.overflowCueBound) {
    nav.dataset.overflowCueBound = '1';
    let cueScrollRaf = null;
    navList.addEventListener('scroll', () => {
      if (cueScrollRaf) return;
      if (typeof requestAnimationFrame === 'function') {
        cueScrollRaf = requestAnimationFrame(() => {
          cueScrollRaf = null;
          updateCityNavOverflowCue(nav, navList);
        });
      } else {
        updateCityNavOverflowCue(nav, navList);
      }
    }, { passive: true });
    let cueResizeRaf = null;
    window.addEventListener('resize', () => {
      if (cueResizeRaf && typeof cancelAnimationFrame === 'function') {
        cancelAnimationFrame(cueResizeRaf);
      }
      if (typeof requestAnimationFrame === 'function') {
        cueResizeRaf = requestAnimationFrame(() => {
          cueResizeRaf = null;
          updateCityNavOverflowCue(nav, navList);
        });
      } else {
        updateCityNavOverflowCue(nav, navList);
      }
    }, { passive: true });
  }
}

function scrollToDayCard(parentLegId, parentLegIndex, dayIndex, blipBtn) {
  const nav = document.getElementById('cityNav');
  if (nav) {
    nav.querySelectorAll('.city-nav-btn').forEach(b => b.classList.remove('active'));
    if (blipBtn) blipBtn.classList.add('active');
  }
  if (typeof updateCityNavPullHandle === 'function') {
    updateCityNavPullHandle();
  }

  const activeTab = document.querySelector('.app-tab-btn.active');
  const tabType = activeTab ? activeTab.getAttribute('data-tab') : (document.body?.getAttribute?.('data-active-tab') || 'itinerary');
  if (tabType !== 'itinerary') {
    if (typeof switchTab === 'function') {
      switchTab('itinerary');
    }
  }

  const isMobile = typeof isMobileViewport === 'function' ? isMobileViewport() : (typeof window !== 'undefined' && window.innerWidth <= 768);

  if (isMobile && typeof scrollToCompactCitySlide === 'function') {
    scrollToCompactCitySlide(parentLegId);
  }

  if (typeof compactItineraryGoToDay === 'function') {
    compactItineraryGoToDay(null, parentLegId, dayIndex);
  }

  const legEl = document.getElementById('leg-' + parentLegId) ||
                document.getElementById(parentLegId) ||
                document.querySelector(`[data-leg-id="${parentLegId}"]`);
  if (legEl && legEl.classList.contains('collapsed')) {
    legEl.classList.remove('collapsed');
  }

  const candidates = [
    document.getElementById(`compact-day-${parentLegId}-${dayIndex}`),
    document.getElementById(`day-${parentLegIndex}-${dayIndex}`),
    document.querySelector(`#leg-${parentLegId} [data-day-index="${dayIndex}"]`),
    document.querySelector(`[data-leg-id="${parentLegId}"][data-day-index="${dayIndex}"]`),
    document.querySelector(`[data-leg-index="${parentLegIndex}"][data-day-index="${dayIndex}"]`),
    legEl
  ];
  const targetDayEl = candidates.find(Boolean);
  if (targetDayEl) {
    if (typeof scrollToElementWithNavOffset === 'function') {
      scrollToElementWithNavOffset(targetDayEl);
    } else if (typeof targetDayEl.scrollIntoView === 'function') {
      targetDayEl.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  }
}

function updateCityNavOverflowCue(nav, navList) {
  if (!nav || !navList) return;
  const maxScrollLeft = Math.max(0, navList.scrollWidth - navList.clientWidth);
  const hasOverflow = maxScrollLeft > 4;
  const scrollLeft = navList.scrollLeft || 0;
  const atStart = !hasOverflow || scrollLeft <= 4;
  const atEnd = !hasOverflow || scrollLeft >= maxScrollLeft - 4;

  nav.classList.toggle('city-nav-has-overflow', hasOverflow);
  nav.classList.toggle('city-nav-at-start', atStart);
  nav.classList.toggle('city-nav-at-end', atEnd);
}

function scrollMobileSwipePagerToCity(pagerSelector, cityId, rebuildAllFn) {
  if (typeof document === 'undefined') return false;
  let pager = document.querySelector(pagerSelector);
  const cityNameLower = String(typeof getCityNameById === 'function' ? getCityNameById(cityId) : '').trim().toLowerCase();
  const findMatchingSlide = (root) => {
    if (!root) return null;
    const slides = Array.from(root.querySelectorAll('[data-role="mobile-swipe-slide"]'));
    return slides.find(s =>
      s.dataset.legId === cityId ||
      s.dataset.cityId === cityId ||
      s.dataset.toCityId === cityId ||
      s.dataset.fromCityId === cityId ||
      (cityNameLower && (
        String(s.dataset.toLocation || '').trim().toLowerCase() === cityNameLower ||
        String(s.dataset.fromLocation || '').trim().toLowerCase() === cityNameLower
      ))
    ) || null;
  };
  let targetSlide = findMatchingSlide(pager);
  if (!targetSlide && typeof rebuildAllFn === 'function') {
    rebuildAllFn();
    pager = document.querySelector(pagerSelector);
    targetSlide = findMatchingSlide(pager);
  }
  if (!pager || !targetSlide) return false;
  const idx = Number(targetSlide.dataset.slideIndex);
  const chip = pager.querySelector(`[data-role="mobile-swipe-chip"][data-slide-index="${idx}"]`);
  if (chip && typeof chip.click === 'function') {
    chip.click();
    return true;
  }
  return false;
}

function focusCityInBudgetTab(cityId, cityName) {
  if (typeof document === 'undefined') return;
  const budgetTab = document.getElementById('tab-budget');
  if (!budgetTab) return;
  const rows = Array.from(budgetTab.querySelectorAll('.budget-mobile-row, .budget-desktop-table tbody tr'));
  rows.forEach(r => {
    r.classList.remove('is-city-focused', 'is-city-dimmed');
  });
  if (!cityId || cityId === 'all') {
    if (typeof window !== 'undefined' && typeof window.scrollTo === 'function' && window.scrollY > 0) {
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
    return;
  }
  const needle = String(cityName || cityId).trim().toLowerCase();
  if (!needle) return;
  const matches = rows.filter(r => String(r.textContent || '').toLowerCase().includes(needle));
  if (matches.length > 0) {
    rows.forEach(r => {
      if (matches.includes(r)) {
        r.classList.add('is-city-focused');
      } else {
        r.classList.add('is-city-dimmed');
      }
    });
    const visibleMatch = matches.find(r => {
      const style = window.getComputedStyle ? window.getComputedStyle(r) : null;
      return !style || style.display !== 'none';
    }) || matches[0];
    if (visibleMatch && typeof visibleMatch.scrollIntoView === 'function') {
      visibleMatch.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
  }
}

function switchCityFilter(targetId) {
  const nav = document.getElementById('cityNav');
  const btn = nav
    ? (nav.querySelector(`.city-nav-btn[data-leg-id="${targetId}"]`) ||
       nav.querySelector(`.city-nav-btn[data-city="${targetId}"]`))
    : null;
  return selectCityFilter(targetId, btn);
}

function selectCityFilter(cityId, btn) {
  const activeTab = document.querySelector('.app-tab-btn.active');
  const tabType = activeTab ? activeTab.getAttribute('data-tab') : (document.body?.getAttribute?.('data-active-tab') || 'itinerary');
  const isMobile = typeof isMobileViewport === 'function' ? isMobileViewport() : (typeof window !== 'undefined' && window.innerWidth <= 768);

  // If tapping currently selected city chip on filterable tables/tabs, toggle back to 'all'
  if (window.currentCityFilter === cityId && cityId !== 'all' && !(isMobile && (tabType === 'itinerary' || tabType === 'map'))) {
    cityId = 'all';
    btn = document.querySelector('#cityNav .city-nav-btn[data-city="all"]') || null;
  }
  window.currentCityFilter = cityId;
  if (typeof currentCityFilter !== 'undefined') {
    currentCityFilter = cityId;
  }

  // Update button states and visited city progression
  const nav = document.getElementById('cityNav');
  if (nav) {
    const allBtns = Array.from(nav.querySelectorAll('.city-nav-btn'));
    if (!btn) {
      btn = nav.querySelector(`.city-nav-btn[data-leg-id="${cityId}"]`) ||
            nav.querySelector(`.city-nav-btn[data-city="${cityId}"]`);
    }
    const activeIdx = btn ? allBtns.indexOf(btn) : -1;
    allBtns.forEach((b, idx) => {
      const isAllOrAdd = b.dataset.city === 'all' || b.classList.contains('city-nav-add-btn');
      b.classList.toggle('active', b === btn);
      b.classList.toggle('is-visited', !isAllOrAdd && activeIdx > 0 && idx < activeIdx);
    });

    const navList = nav.querySelector('.city-nav-list');
    if (navList && btn) {
      if (typeof scrollChildIntoHorizontalView === 'function') {
        scrollChildIntoHorizontalView(navList, btn, { behavior: 'smooth', align: cityId === 'all' ? 'start' : 'center' });
      } else {
        navList.scrollTo({
          left: cityId === 'all' ? 0 : Math.max(0, btn.offsetLeft - navList.offsetLeft - (navList.clientWidth - btn.offsetWidth) / 2),
          behavior: 'smooth'
        });
      }
    }
  }

  if (typeof updateCityNavPullHandle === 'function') {
    updateCityNavPullHandle();
  }

  if (cityId === 'all') {
    // Show all - rebuild or reset view
    if (tabType === 'transport' && typeof buildTransportTab === 'function') {
      if (typeof resetMobilePagerActiveIndex === 'function') resetMobilePagerActiveIndex('transport-swipe');
      buildTransportTab('all');
      if (typeof highlightCityNavByCityId === 'function') highlightCityNavByCityId('all');
    } else if (tabType === 'accom' && typeof buildAccomTab === 'function') {
      if (typeof resetMobilePagerActiveIndex === 'function') resetMobilePagerActiveIndex('stay-swipe');
      buildAccomTab('all');
      if (typeof highlightCityNavByCityId === 'function') highlightCityNavByCityId('all');
    } else if (tabType === 'map') {
      if (typeof resetMapViewToAll === 'function') resetMapViewToAll();
      else if (typeof buildJourneyMap === 'function') buildJourneyMap();
      if (typeof highlightCityNavByCityId === 'function') highlightCityNavByCityId('all');
    } else if (tabType === 'budget') {
      focusCityInBudgetTab('all', '');
      if (typeof highlightCityNavByCityId === 'function') highlightCityNavByCityId('all');
    } else if (tabType === 'itinerary') {
      if (isMobile) {
        if (typeof resetMobilePagerActiveIndex === 'function') resetMobilePagerActiveIndex('compact-city-swipe');
        buildItinerary();
      } else {
        if (typeof window !== 'undefined' && typeof window.scrollTo === 'function' && window.scrollY > 0) {
          window.scrollTo({ top: 0, behavior: 'smooth' });
        }
        buildItinerary();
      }
    }
  } else {
    // Filter or focus by leg / city across active tab
    const targetLeg = Array.isArray(appData)
      ? (appData.find(l => String(l.id) === String(cityId)) ||
         appData.find(l => cleanCityNavLabel(l.label || '').toLowerCase() === String(cityId).toLowerCase()))
      : null;
    const legId = targetLeg ? targetLeg.id : cityId;
    const cityName = targetLeg
      ? cleanCityNavLabel(targetLeg.label || (typeof getLegPrimaryCityName === 'function' ? getLegPrimaryCityName(targetLeg) : ''))
      : (typeof getCityNameById === 'function' ? getCityNameById(cityId) : cityId);

    if (tabType === 'transport' && typeof buildTransportTab === 'function') {
      const transportFilter = legId || cityName || cityId;
      if (isMobile) {
        if (!scrollMobileSwipePagerToCity('#tab-transport .transport-swipe-pager', transportFilter, () => buildTransportTab('all'))) {
          buildTransportTab(transportFilter);
        }
        if (typeof highlightCityNavByCityId === 'function') highlightCityNavByCityId(transportFilter, cityName);
      } else {
        buildTransportTab(transportFilter);
      }
    } else if (tabType === 'accom' && typeof buildAccomTab === 'function') {
      const accomFilter = legId || cityName || cityId;
      if (isMobile) {
        if (!scrollMobileSwipePagerToCity('#tab-accom .stay-swipe-pager', accomFilter, () => buildAccomTab('all'))) {
          buildAccomTab(accomFilter);
        }
        if (typeof highlightCityNavByCityId === 'function') highlightCityNavByCityId(accomFilter, cityName);
      } else {
        buildAccomTab(accomFilter);
      }
    } else if (tabType === 'map') {
      if (typeof focusCityOnMap === 'function') focusCityOnMap(cityName || cityId);
      if (typeof highlightCityNavByCityId === 'function') highlightCityNavByCityId(cityName || cityId, cityName);
    } else if (tabType === 'budget') {
      focusCityInBudgetTab(cityId, cityName);
      if (typeof highlightCityNavByCityId === 'function') highlightCityNavByCityId(cityId, cityName);
    } else if (tabType === 'itinerary') {
      if (isMobile) {
        if (!scrollToCompactCitySlide(legId, cityName)) {
          scrollToCity(legId);
        }
      } else {
        const legEl = document.getElementById(`leg-${legId}`) ||
                      document.getElementById(legId) ||
                      document.querySelector(`[data-leg-id="${legId}"]`);
        if (legEl && typeof scrollToElementWithNavOffset === 'function') {
          scrollToElementWithNavOffset(legEl);
        } else {
          scrollToCity(legId);
        }
      }
    }
  }

  if (typeof syncDesktopSplitToDayInView === 'function' && typeof window !== 'undefined' && window.innerWidth >= 1024) {
    setTimeout(() => syncDesktopSplitToDayInView(true), 120);
  }
}

function scrollToCity(cityId) {
  const cityName = typeof getCityNameById === 'function' ? getCityNameById(cityId) : '';
  const citySlug = String(cityId || '').replace(/^(city|leg)-/, '');

  const candidateElementIds = [
    'leg-' + cityId,
    cityId,
    'leg-' + citySlug,
    'leg-leg-' + citySlug
  ];

  for (const elementId of candidateElementIds) {
    const legEl = document.getElementById(elementId);
    if (scrollToElementWithNavOffset(legEl)) return;
  }

  const directAttrEl = document.querySelector(`[data-leg-id="${cityId}"]`);
  if (directAttrEl && scrollToElementWithNavOffset(directAttrEl)) return;

  for (let i = 0; i < (appData || []).length; i++) {
    const leg = appData[i];
    if (!leg) continue;
    const legSlug = String(leg.id || '').replace(/^(city|leg)-/, '');
    if (leg.cityId === cityId || (citySlug && legSlug === citySlug)) {
      if (scrollToElementWithNavOffset(getLegElement(leg))) return;
    }
  }

  if (!cityName) return;

  // Match stopover legs where the city is the leg label but not the day destination.
  for (let i = 0; i < appData.length; i++) {
    const leg = appData[i];
    const cleanLabel = cleanCityNavLabel(leg.label).toLowerCase();
    if (cleanLabel === cityName.toLowerCase() || (citySlug && cleanLabel.includes(citySlug.toLowerCase()))) {
      if (scrollToElementWithNavOffset(getLegElement(leg))) return;
    }
  }

  // Match itinerary day from/to references.
  for (let i = 0; i < appData.length; i++) {
    const leg = appData[i];
    const hasCity = (leg.days || []).some(day => day.from === cityName || day.to === cityName);

    if (hasCity) {
      if (scrollToElementWithNavOffset(getLegElement(leg))) return;
    }
  }

  // Match transport-only transit cities, such as London in a Zurich to Bangkok via London journey.
  const journeyLeg = findLegForJourneyCity(cityId, cityName);
  if (journeyLeg) scrollToElementWithNavOffset(getLegElement(journeyLeg));
}

// Expose itinerary functions to window scope for HTML onclick handlers

window.selectCityFilter = selectCityFilter;
window.switchCityFilter = switchCityFilter;
window.scrollToDayCard = scrollToDayCard;
window.updateCityNavActiveState = updateCityNavActiveState;
window.syncCityNavHighlightToLeg = syncCityNavHighlightToLeg;
window.buildCityNav = buildCityNav;
window.getStayDisplayForDay = getStayDisplayForDay;
window.getDailyTimelineMapRoute = getDailyTimelineMapRoute;
window.openDailyTimelineInMaps = openDailyTimelineInMaps;
window.toggleFoodQuestDetails = toggleFoodQuestDetails;
window.toggleTipsCardDetails = toggleTipsCardDetails;
window.toggleActivitiesCardDetails = toggleActivitiesCardDetails;
window.compactItineraryGoToDay = compactItineraryGoToDay;
window.captureCompactDayPagerStates = captureCompactDayPagerStates;
window.restoreCompactDayPagerScrollPositions = restoreCompactDayPagerScrollPositions;
window.renderCompactDayPager = renderCompactDayPager;
window.findItineraryPositionForDate = findItineraryPositionForDate;
window.getCurrentTripPosition = getCurrentTripPosition;
window.applyCurrentTripPositionForTab = applyCurrentTripPositionForTab;
window.initializeItineraryPositionForToday = initializeItineraryPositionForToday;
window.getCustomDayTitle = getCustomDayTitle;
window.getChronologicalLegSequence = getChronologicalLegSequence;
window.getCompactMobileLegSequence = getCompactMobileLegSequence;

// Expand to show a city in the itinerary
function expandToCity(cityId) {
  if (!cityId) return;
// Find the leg that contains this city
  const leg = appData.find(l => l.days.some(d => d.to === getCityNameById(cityId) || d.from === getCityNameById(cityId)));
  if (leg) {
// Expand the leg if collapsed
    const legEl = document.querySelector(`[data-leg-id="${leg.id}"]`);
    if (legEl) {
      legEl.classList.add('expanded');
// Scroll to the leg
      smoothScrollTo(legEl);
    }
  }
}
window.expandToCity = expandToCity;


