document.addEventListener('DOMContentLoaded', () => {
  const enabledToggle = document.getElementById('extension-enabled');
  const countInput = document.getElementById('pigeon-count');
  const rendererSelect = document.getElementById('renderer-select');
  const zonesToggle = document.getElementById('show-zones');
  const reloadBtn = document.getElementById('reload-btn');

  // Load initial values from storage
  chrome.storage.local.get(['extensionEnabled', 'pigeonCount', 'showZones', 'renderer'], (result) => {
    enabledToggle.checked = result.extensionEnabled !== false;
    if (result.pigeonCount !== undefined) {
      countInput.value = result.pigeonCount;
    }
    if (result.showZones !== undefined) {
      zonesToggle.checked = result.showZones;
    }
    if (result.renderer !== undefined) {
      rendererSelect.value = result.renderer;
    }
  });

  // Handle extension toggle
  enabledToggle.addEventListener('change', (e) => {
    const enabled = e.target.checked;
    chrome.storage.local.set({ extensionEnabled: enabled });
    sendMessage({ type: 'TOGGLE_EXTENSION', enabled });
  });

  // Handle count change (just save, don't apply)
  countInput.addEventListener('change', (e) => {
    const val = parseInt(e.target.value) || 0;
    chrome.storage.local.set({ pigeonCount: val });
  });

  // Handle renderer change (just save, don't apply)
  rendererSelect.addEventListener('change', (e) => {
    const val = e.target.value;
    chrome.storage.local.set({ renderer: val });
  });

  // Handle zones toggle
  zonesToggle.addEventListener('change', (e) => {
    const enabled = e.target.checked;
    chrome.storage.local.set({ showZones: enabled });
    sendMessage({ type: 'TOGGLE_ZONES', enabled });
  });

  // Handle reload
  reloadBtn.addEventListener('click', () => {
    const val = parseInt(countInput.value) || 0;
    const renderer = rendererSelect.value;
    chrome.storage.local.set({ pigeonCount: val, renderer: renderer });
    sendMessage({ type: 'RELOAD', count: val, renderer: renderer });
  });

  function sendMessage(msg) {
    chrome.tabs.query({ active: true, currentWindow: true }, (tabs) => {
      if (tabs[0]) {
        chrome.tabs.sendMessage(tabs[0].id, msg).catch(err => {
          console.log('Tab not ready or content script not loaded');
        });
      }
    });
  }
});
