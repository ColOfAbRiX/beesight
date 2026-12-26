/**
 * Wind-correction chip: one button per tab that shows whether the wind
 * correction is active and toggles it on click.
 *
 * Each tab that wants a chip supplies a host element and a tab id. The
 * module creates the button, keeps it in sync with the wind state via
 * refresh(), and reports clicks back through onChange so the owner can
 * apply or remove the correction everywhere at once.
 */
window.windChip = (function () {
  function create(config) {
    var host = config.host;
    var tabId = config.tabId;
    var onChange = typeof config.onChange === 'function' ? config.onChange : function () {};
    var element = null;
    var active = false;
    var mode = 'none';

    function render() {
      if (!element) return;
      element.hidden = mode === 'none';
      element.textContent = active ? 'Wind correction' : 'Apply wind correction';
      element.classList.toggle('off', !active);
    }

    function mount() {
      if (!host || element) return;
      element = document.createElement('button');
      element.type = 'button';
      element.className = 'wind-chip pill';
      element.dataset.windChip = tabId;
      element.title = 'Turn the wind correction on or off for this tab.';
      element.addEventListener('click', function () {
        active = !active;
        render();
        onChange();
      });
      host.appendChild(element);
      render();
    }

    mount();

    return {
      element: function () {
        return element;
      },
      refresh: function (state) {
        if (state && state.active !== undefined) active = state.active;
        if (state && state.mode !== undefined) mode = state.mode;
        render();
      },
      unmount: function () {
        if (element && element.parentElement) element.parentElement.removeChild(element);
        element = null;
      },
    };
  }

  return { create: create };
})();
