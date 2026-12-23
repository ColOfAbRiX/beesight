    (function () {
      var tabs = document.querySelectorAll('.tab');
      function activateTab(tab) {
        tabs.forEach(function (other) {
          other.classList.toggle('active', other === tab);
          other.setAttribute('aria-selected', other === tab ? 'true' : 'false');
        });
        document.querySelectorAll('.tab-panel').forEach(function (panel) {
          panel.classList.toggle('active', panel.id === 'tab-' + tab.dataset.tab);
        });
        if (tab.dataset.tab === 'maps' && window.showTrackMap) { window.showTrackMap(); }
        if (tab.dataset.tab === 'swoop' && window.showSwoopPlots) { window.showSwoopPlots(); }
        if (tab.dataset.tab === 'polar' && window.showPolar) { window.showPolar(); }
        if (tab.dataset.tab === 'data' && window.showDataTable) { window.showDataTable(); }
        if (tab.dataset.tab === 'wind' && window.showWind) { window.showWind(); }
        if (typeof window.syncTableUnits === 'function') { window.syncTableUnits(); }
        window.dispatchEvent(new Event('resize'));
      }
      function tabForHash() {
        var name = location.hash.slice(1);
        for (var i = 0; i < tabs.length; i += 1) {
          if (tabs[i].dataset.tab === name && !tabs[i].disabled) return tabs[i];
        }
        return null;
      }
      tabs.forEach(function (tab) {
        tab.addEventListener('click', function () {
          activateTab(tab);
          if (location.hash.slice(1) !== tab.dataset.tab) location.hash = tab.dataset.tab;
        });
      });
      window.addEventListener('hashchange', function () {
        var target = tabForHash();
        if (target && !target.classList.contains('active')) activateTab(target);
      });
      window.addEventListener('load', function () {
        var target = tabForHash();
        if (target && !target.classList.contains('active')) activateTab(target);
      });
    })();
