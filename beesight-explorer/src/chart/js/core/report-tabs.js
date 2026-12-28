(function () {
  var STORAGE_KEY = 'beesight-active-tab';
  var tabs = document.querySelectorAll('.tab');

  function activateTab(tab) {
    tabs.forEach(function (other) {
      other.classList.toggle('active', other === tab);
      other.setAttribute('aria-selected', other === tab ? 'true' : 'false');
    });
    document.querySelectorAll('.tab-panel').forEach(function (panel) {
      panel.classList.toggle('active', panel.id === 'tab-' + tab.dataset.tab);
    });
    if (tab.dataset.tab === 'maps' && window.showTrackMap) {
      window.showTrackMap();
    }
    if (tab.dataset.tab === 'swoop' && window.showSwoopPlots) {
      window.showSwoopPlots();
    }
    if (tab.dataset.tab === 'polar' && window.showPolar) {
      window.showPolar();
    }
    if (tab.dataset.tab === 'data' && window.showDataTable) {
      window.showDataTable();
    }
    if (tab.dataset.tab === 'wind' && window.showWind) {
      window.showWind();
    }
    if (typeof window.syncTableUnits === 'function') {
      window.syncTableUnits();
    }
    window.dispatchEvent(new Event('resize'));
  }

  function tabForHash() {
    var name = location.hash.slice(1);
    for (var i = 0; i < tabs.length; i += 1) {
      if (tabs[i].dataset.tab === name && !tabs[i].disabled) return tabs[i];
    }
    return null;
  }

  function persistTab(tab) {
    try {
      sessionStorage.setItem(STORAGE_KEY, tab.dataset.tab);
    } catch (e) {
      // sessionStorage unavailable; ignore
    }
  }

  function activatePersistedTab() {
    var saved = null;
    try {
      saved = sessionStorage.getItem(STORAGE_KEY);
    } catch (e) {
      // sessionStorage unavailable; ignore
    }
    var target = null;
    if (saved) {
      target = document.getElementById('tabbtn-' + saved);
      if (!target || target.disabled) target = null;
    }
    if (!target) target = tabForHash();
    if (target && !target.classList.contains('active')) activateTab(target);
  }

  tabs.forEach(function (tab) {
    tab.addEventListener('click', function () {
      activateTab(tab);
      persistTab(tab);
      if (location.hash.slice(1) !== tab.dataset.tab) location.hash = tab.dataset.tab;
    });
  });

  window.addEventListener('hashchange', function () {
    var target = tabForHash();
    if (target && !target.classList.contains('active')) activateTab(target);
  });

  // Defer tab activation until all page inits (charts, wind, polar, etc.) have run,
  // so that showWind/showPolar/etc. find their DOM ready. Signalled by the page's
  // inline script with a 'beesight:inits-done' event.
  window.addEventListener(
    'beesight:inits-done',
    function () {
      activatePersistedTab();
    },
    { once: true },
  );
})();
