(function() {
  'use strict';

  var CONFIG = {
    appName: 'Erste Hilfe',
    storageKey: 'mdg_erste_hilfe',
    contentUrl: 'content.json',
  };

  var WIZARD_STEPS = ['sehen', 'schuetzen', 'retten', 'pruefen', 'notruf', 'helfen', 'paket'];

  var state = {
    currentScreen: 'home',
    screenHistory: [],
    content: null,
    wizardStepIndex: 0,
    wizardIslandId: null,
    branchAwake: null,
    branchBreath: null,
    selectedIslandId: null,
    selectedConditionId: null,
  };

  var screens = {};

  function collectScreens() {
    document.querySelectorAll('.screen').forEach(function(s) {
      if (s.id) screens[s.id] = s;
    });
  }

  function saveState() {
    try {
      localStorage.setItem(CONFIG.storageKey, JSON.stringify({
        wizardIslandId: state.wizardIslandId,
        selectedIslandId: state.selectedIslandId,
      }));
    } catch (e) {}
  }

  function loadSavedState() {
    try {
      var saved = JSON.parse(localStorage.getItem(CONFIG.storageKey));
      if (saved && saved.wizardIslandId) state.wizardIslandId = saved.wizardIslandId;
      if (saved && saved.selectedIslandId) state.selectedIslandId = saved.selectedIslandId;
    } catch (e) {}
  }

  function navigateTo(screenId, options) {
    options = options || {};
    if (options.addToHistory !== false && state.currentScreen) {
      state.screenHistory.push(state.currentScreen);
    }
    Object.values(screens).forEach(function(s) { s.classList.add('hidden'); });
    if (screens[screenId]) {
      screens[screenId].classList.remove('hidden');
      state.currentScreen = screenId;
      onScreenEnter(screenId);
      focusFirst(screens[screenId]);
    }
  }

  function navigateBack() {
    if (state.screenHistory.length > 0) {
      navigateTo(state.screenHistory.pop(), { addToHistory: false });
    }
  }

  function isVisibleFocusable(el) {
    if (!el || !el.classList.contains('focusable') || el.disabled || el.classList.contains('hidden')) {
      return false;
    }
    var parent = el.parentElement;
    while (parent && parent !== document.body) {
      if (parent.classList && parent.classList.contains('hidden')) return false;
      parent = parent.parentElement;
    }
    return true;
  }

  function getFocusables(container) {
    return Array.from(container.querySelectorAll('.focusable')).filter(isVisibleFocusable);
  }

  function focusFirst(container) {
    var focusables = getFocusables(container);
    if (focusables.length) focusables[0].focus();
  }

  function moveFocus(direction) {
    var container = screens[state.currentScreen];
    if (!container) return;

    var focusables = getFocusables(container);
    if (focusables.length === 0) return;

    var idx = focusables.indexOf(document.activeElement);
    if (idx === -1) {
      focusFirst(container);
      return;
    }

    var nextIdx;
    if (direction === 'up' || direction === 'left') {
      nextIdx = idx > 0 ? idx - 1 : focusables.length - 1;
    } else {
      nextIdx = idx < focusables.length - 1 ? idx + 1 : 0;
    }
    focusables[nextIdx].focus();
    focusables[nextIdx].scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  }

  function showToast(message) {
    var toast = document.getElementById('toast');
    if (!toast) {
      toast = document.createElement('div');
      toast.id = 'toast';
      toast.className = 'toast';
      document.body.appendChild(toast);
    }
    toast.textContent = message;
    toast.classList.add('visible');
    setTimeout(function() { toast.classList.remove('visible'); }, 2500);
  }

  function getIsland(id) {
    if (!state.content || !state.content.islands) return null;
    for (var i = 0; i < state.content.islands.length; i++) {
      if (state.content.islands[i].id === id) return state.content.islands[i];
    }
    return null;
  }

  function getSchemaStep(id) {
    if (!state.content || !state.content.schema) return null;
    for (var i = 0; i < state.content.schema.length; i++) {
      if (state.content.schema[i].id === id) return state.content.schema[i];
    }
    return null;
  }

  function setLoading(show) {
    var loading = document.getElementById('loading');
    var panel = document.getElementById('home-panel');
    if (loading) loading.classList.toggle('hidden', !show);
    if (panel && show) panel.classList.add('hidden');
  }

  function setError(show, message) {
    var error = document.getElementById('error');
    if (!error) return;
    error.classList.toggle('hidden', !show);
    if (message) {
      var msg = error.querySelector('.error-message');
      if (msg) msg.textContent = message;
    }
  }

  function showHomePanel() {
    document.getElementById('loading').classList.add('hidden');
    document.getElementById('error').classList.add('hidden');
    document.getElementById('home-panel').classList.remove('hidden');
    var note = document.getElementById('source-note');
    if (note && state.content && state.content.meta) {
      note.textContent = state.content.meta.attribution || state.content.meta.source;
    }
  }

  function loadContent() {
    setLoading(true);
    setError(false);

    return fetch(CONFIG.contentUrl)
      .then(function(res) {
        if (!res.ok) throw new Error('HTTP ' + res.status);
        return res.json();
      })
      .then(function(data) {
        state.content = data;
        setLoading(false);
        showHomePanel();
      })
      .catch(function(err) {
        setLoading(false);
        setError(true, err.message || 'Inhalte nicht geladen');
      });
  }

  function renderBullets(listEl, items) {
    if (!listEl) return;
    listEl.innerHTML = '';
    (items || []).forEach(function(text) {
      var li = document.createElement('li');
      li.textContent = text;
      listEl.appendChild(li);
    });
  }

  function renderSymptomsList() {
    var list = document.getElementById('symptoms-list');
    if (!list || !state.content) return;
    list.innerHTML = '';
    state.content.islands.forEach(function(island) {
      var btn = document.createElement('button');
      btn.className = 'list-item focusable';
      btn.dataset.action = 'pick-symptom';
      btn.dataset.islandId = island.id;
      btn.innerHTML =
        '<span class="list-item-icon">' + island.number + '</span>' +
        '<div class="list-item-content">' +
          '<div class="list-item-title">' + island.title + '</div>' +
          '<div class="list-item-meta">' + island.shortHint + '</div>' +
        '</div>';
      list.appendChild(btn);
    });
  }

  function renderIslandsList() {
    var list = document.getElementById('islands-list');
    if (!list || !state.content) return;
    list.innerHTML = '';
    state.content.islands.forEach(function(island) {
      var btn = document.createElement('button');
      btn.className = 'list-item focusable';
      btn.dataset.action = 'view-island';
      btn.dataset.islandId = island.id;
      btn.innerHTML =
        '<span class="list-item-icon">' + island.number + '</span>' +
        '<div class="list-item-content">' +
          '<div class="list-item-title">' + island.title + '</div>' +
          '<div class="list-item-meta">' + island.massnahmenpaket.join(' · ') + '</div>' +
        '</div>';
      list.appendChild(btn);
    });
  }

  function renderIslandDetail(islandId) {
    var island = getIsland(islandId);
    if (!island) return;
    state.selectedIslandId = islandId;
    saveState();

    document.getElementById('island-detail-title').textContent =
      'Lerninsel ' + island.number;
    renderBullets(document.getElementById('island-recognition'), island.recognition);
    renderBullets(document.getElementById('island-massnahmen'), island.massnahmenpaket);

    var condList = document.getElementById('island-conditions-list');
    condList.innerHTML = '';
    (island.conditions || []).forEach(function(cond) {
      var btn = document.createElement('button');
      btn.className = 'list-item focusable';
      btn.dataset.action = 'view-condition';
      btn.dataset.islandId = island.id;
      btn.dataset.conditionId = cond.id;
      btn.innerHTML =
        '<div class="list-item-content">' +
          '<div class="list-item-title">' + cond.title + '</div>' +
        '</div>' +
        '<span class="list-item-badge">&#8594;</span>';
      condList.appendChild(btn);
    });
  }

  function renderConditionDetail(islandId, conditionId) {
    var island = getIsland(islandId);
    if (!island) return;
    var cond = null;
    (island.conditions || []).forEach(function(c) {
      if (c.id === conditionId) cond = c;
    });
    if (!cond) return;

    state.selectedIslandId = islandId;
    state.selectedConditionId = conditionId;

    document.getElementById('condition-title').textContent = cond.title;
    renderBullets(document.getElementById('condition-recognition'), cond.recognition);
    renderBullets(document.getElementById('condition-steps'), cond.steps);

    var infoBox = document.getElementById('condition-info-box');
    var infoText = document.getElementById('condition-info');
    if (cond.info) {
      infoBox.classList.remove('hidden');
      infoText.textContent = cond.info;
    } else {
      infoBox.classList.add('hidden');
    }
  }

  function renderNotruf() {
    if (!state.content) return;
    var n = state.content.notruf;
    document.getElementById('notruf-number').textContent = state.content.emergencyNumber || '112';
    document.getElementById('notruf-subtitle').textContent = n.subtitle || n.title;
    var list = document.getElementById('notruf-list');
    list.innerHTML = '';
    (n.items || []).forEach(function(item) {
      var li = document.createElement('li');
      li.textContent = item;
      list.appendChild(li);
    });
  }

  function renderSchemaRef() {
    var container = document.getElementById('schema-ref-content');
    if (!container || !state.content) return;
    container.innerHTML = '';

    (state.content.schema || []).forEach(function(step) {
      var block = document.createElement('div');
      block.className = 'schema-block';
      block.innerHTML = '<h3>' + step.title + '</h3>';
      var ul = document.createElement('ul');
      ul.className = 'bullet-list';
      (step.bullets || []).forEach(function(b) {
        var li = document.createElement('li');
        li.textContent = b;
        ul.appendChild(li);
      });
      block.appendChild(ul);
      container.appendChild(block);
    });

    var paket = state.content.paket;
    if (paket) {
      var pBlock = document.createElement('div');
      pBlock.className = 'schema-block';
      pBlock.innerHTML = '<h3>' + paket.title + '</h3>';
      if (paket.subtitle) {
        var sub = document.createElement('p');
        sub.className = 'settings-hint';
        sub.textContent = paket.subtitle;
        pBlock.appendChild(sub);
      }
      var pul = document.createElement('ul');
      pul.className = 'bullet-list accent';
      (paket.items || []).forEach(function(item) {
        var li = document.createElement('li');
        li.textContent = item;
        pul.appendChild(li);
      });
      pBlock.appendChild(pul);
      container.appendChild(pBlock);
    }
  }

  function renderPrevention() {
    var container = document.getElementById('prevention-content');
    if (!container || !state.content) return;
    container.innerHTML = '';
    state.content.islands.forEach(function(island) {
      if (!island.prevention || island.prevention.length === 0) return;
      var block = document.createElement('div');
      block.className = 'prevention-block';
      block.innerHTML = '<h3>' + island.title + '</h3>';
      var ul = document.createElement('ul');
      ul.className = 'bullet-list';
      island.prevention.forEach(function(p) {
        var li = document.createElement('li');
        li.textContent = p;
        ul.appendChild(li);
      });
      block.appendChild(ul);
      container.appendChild(block);
    });
  }

  function applyBranchLogic() {
    if (state.branchAwake === 'no' && state.branchBreath === 'yes') {
      state.wizardIslandId = 'nicht-erweckbar';
      showToast('Leitsymptom: Nicht erweckbar');
    } else if (state.branchAwake === 'no' && state.branchBreath === 'no') {
      state.wizardIslandId = 'keine-atemung';
      showToast('Leitsymptom: Keine Atmung');
    }
    saveState();
    updateBranchUI();
  }

  function updateBranchUI() {
    var hint = document.getElementById('branch-hint');
    if (!hint) return;

    document.querySelectorAll('[data-action="branch-awake"]').forEach(function(btn) {
      btn.classList.toggle('selected', btn.dataset.value === state.branchAwake);
    });
    document.querySelectorAll('[data-action="branch-breath"]').forEach(function(btn) {
      btn.classList.toggle('selected', btn.dataset.value === state.branchBreath);
    });

    if (state.branchAwake === 'no' && state.branchBreath === 'yes') {
      hint.textContent = 'Stabile Seitenlage (Lerninsel 1).';
    } else if (state.branchAwake === 'no' && state.branchBreath === 'no') {
      hint.textContent = 'HLW und AED (Lerninsel 2).';
    } else if (state.branchAwake === 'yes' && state.branchBreath === 'no') {
      hint.textContent = 'Atemnot — Notruf 112, Maßnahmenpaket prüfen.';
    } else if (state.branchAwake === 'yes') {
      hint.textContent = 'Weiteres Leitsymptom beachten oder gewähltes Maßnahmenpaket.';
    } else {
      hint.textContent = '';
    }
  }

  function startWizard(islandId) {
    state.wizardStepIndex = 0;
    state.wizardIslandId = islandId || state.wizardIslandId;
    state.branchAwake = null;
    state.branchBreath = null;
    saveState();
    navigateTo('wizard');
  }

  function renderWizardStep() {
    if (!state.content) return;

    var stepId = WIZARD_STEPS[state.wizardStepIndex];
    var island = state.wizardIslandId ? getIsland(state.wizardIslandId) : null;

    document.getElementById('wizard-progress').textContent =
      'Schritt ' + (state.wizardStepIndex + 1) + '/' + WIZARD_STEPS.length;

    var chip = document.getElementById('wizard-island-chip');
    chip.innerHTML = '';
    if (island) {
      var c = document.createElement('span');
      c.className = 'chip';
      c.textContent = island.title;
      chip.appendChild(c);
    }

    var pruefenEl = document.getElementById('wizard-pruefen');
    var paketCheck = document.getElementById('wizard-paket-check');
    pruefenEl.classList.add('hidden');
    paketCheck.classList.add('hidden');

    var titleEl = document.getElementById('wizard-step-title');
    var bulletsEl = document.getElementById('wizard-bullets');

    if (stepId === 'helfen' && island) {
      titleEl.textContent = 'Helfen — ' + island.title;
      renderBullets(bulletsEl, island.helfenSteps || island.massnahmenpaket);
    } else if (stepId === 'paket') {
      titleEl.textContent = state.content.paket.title;
      renderBullets(bulletsEl, []);
      paketCheck.classList.remove('hidden');
      var checkList = document.getElementById('paket-check-list');
      checkList.innerHTML = '';
      (state.content.paket.items || []).forEach(function(item) {
        var li = document.createElement('li');
        li.textContent = item;
        checkList.appendChild(li);
      });
    } else if (stepId === 'notruf') {
      titleEl.textContent = 'Notruf ' + (state.content.emergencyNumber || '112');
      renderBullets(bulletsEl, state.content.notruf.items || []);
    } else if (stepId === 'pruefen') {
      var schemaStep = getSchemaStep('pruefen');
      titleEl.textContent = schemaStep ? schemaStep.title : 'Prüfen';
      renderBullets(bulletsEl, schemaStep ? schemaStep.bullets : []);
      pruefenEl.classList.remove('hidden');
      updateBranchUI();
    } else {
      var schema = getSchemaStep(stepId);
      titleEl.textContent = schema ? schema.title : stepId;
      renderBullets(bulletsEl, schema ? schema.bullets : []);
    }

    updateWizardNavState();
  }

  function wizardNext() {
    if (state.wizardStepIndex < WIZARD_STEPS.length - 1) {
      state.wizardStepIndex++;
      renderWizardStep();
      focusFirst(screens.wizard);
    } else {
      showToast('Schema abgeschlossen');
      navigateBack();
    }
  }

  function wizardBack() {
    if (state.wizardStepIndex > 0) {
      state.wizardStepIndex--;
      renderWizardStep();
      focusFirst(screens.wizard);
    } else {
      wizardExit();
    }
  }

  function updateWizardNavState() {
    var backBtn = document.querySelector('#wizard [data-action="wizard-back"]');
    if (backBtn) {
      backBtn.textContent = state.wizardStepIndex > 0 ? 'Zurück' : 'Beenden';
    }
  }

  function wizardExit() {
    state.wizardStepIndex = 0;
    navigateBack();
  }

  function handleAction(action, element) {
    switch (action) {
      case 'back':
        navigateBack();
        break;
      case 'retry':
        loadContent();
        break;
      case 'emergency':
        navigateTo('symptoms');
        break;
      case 'islands':
        navigateTo('islands');
        break;
      case 'notruf':
        navigateTo('notruf');
        break;
      case 'schema-ref':
        navigateTo('schema-ref');
        break;
      case 'prevention':
        navigateTo('prevention');
        break;
      case 'pick-symptom':
        startWizard(element.dataset.islandId);
        break;
      case 'view-island':
        state.selectedIslandId = element.dataset.islandId;
        renderIslandDetail(element.dataset.islandId);
        navigateTo('island-detail');
        break;
      case 'view-condition':
        renderConditionDetail(element.dataset.islandId, element.dataset.conditionId);
        navigateTo('condition-detail');
        break;
      case 'start-wizard-island':
        startWizard(state.selectedIslandId);
        break;
      case 'wizard-next':
        wizardNext();
        break;
      case 'wizard-back':
        wizardBack();
        break;
      case 'wizard-exit':
        wizardExit();
        break;
      case 'branch-awake':
        state.branchAwake = element.dataset.value;
        applyBranchLogic();
        break;
      case 'branch-breath':
        state.branchBreath = element.dataset.value;
        applyBranchLogic();
        break;
      default:
        break;
    }
  }

  function onScreenEnter(screenId) {
    switch (screenId) {
      case 'symptoms':
        renderSymptomsList();
        break;
      case 'islands':
        renderIslandsList();
        break;
      case 'island-detail':
        if (state.selectedIslandId) renderIslandDetail(state.selectedIslandId);
        break;
      case 'condition-detail':
        if (state.selectedIslandId && state.selectedConditionId) {
          renderConditionDetail(state.selectedIslandId, state.selectedConditionId);
        }
        break;
      case 'notruf':
        renderNotruf();
        break;
      case 'schema-ref':
        renderSchemaRef();
        break;
      case 'prevention':
        renderPrevention();
        break;
      case 'wizard':
        renderWizardStep();
        break;
    }
  }

  function setupEvents() {
    document.addEventListener('click', function(e) {
      var actionEl = e.target.closest('[data-action]');
      if (actionEl) handleAction(actionEl.dataset.action, actionEl);
    });

    document.addEventListener('keydown', function(e) {
      switch (e.key) {
        case 'ArrowUp':
        case 'ArrowDown':
        case 'ArrowLeft':
        case 'ArrowRight':
          moveFocus(e.key === 'ArrowUp' || e.key === 'ArrowLeft' ? 'up' : 'down');
          e.preventDefault();
          break;
        case 'Enter':
          if (document.activeElement &&
              document.activeElement.classList.contains('focusable')) {
            document.activeElement.click();
          }
          e.preventDefault();
          break;
        case 'Escape':
          if (state.currentScreen === 'wizard') wizardExit();
          else navigateBack();
          e.preventDefault();
          break;
      }
    });
  }

  function init() {
    collectScreens();
    loadSavedState();
    setupEvents();
    loadContent().then(function() {
      navigateTo('home', { addToHistory: false });
    });
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
