(function () {
  'use strict';
  if (window.__pigeons_initialized) return;
  window.__pigeons_initialized = true;

  console.log('Pigeons!!!! Extension initialized.');

  let pigeons = [];
  let currentCount = 5;
  let currentRenderer = 'PNGRenderer';
  let extensionEnabled = true;
  let extensionActive = false;
  let showZones = false;
  let debugOverlay = null;
  let breadCrumbManager = null;

  function spawnPigeons(count, rendererName) {
    if (!extensionActive) return;

    console.log(`Pigeons!!!! Clearing existing ${pigeons.length} pigeons and spawning ${count} new ones with ${rendererName}.`);
    pigeons.forEach(p => p.destroy());
    pigeons = [];

    try {
      const RendererClass = window[rendererName];
      if (window.Pigeon && RendererClass) {
        for (let i = 0; i < count; i++) {
          pigeons.push(new window.Pigeon(
            new RendererClass(),
            window.PIGEON_CONFIG,
            window.MouseTracker,
            window.PIGEON_STATES,
            breadCrumbManager
          ));
        }
        console.log(`Pigeons!!!! Successfully spawned ${pigeons.length} pigeons.`);
      } else {
        console.error(`Pigeons!!!! Pigeon or ${rendererName} class missing. Check manifest loading order.`);
      }
    } catch (e) {
      console.error('Pigeons!!!! Error spawning pigeons:', e);
    }
  }

  function removeDebugOverlay() {
    if (!debugOverlay) return;
    debugOverlay.remove();
    debugOverlay = null;
  }

  function activateExtension() {
    if (extensionActive) return;
    extensionActive = true;

    if (window.BreadCrumbManager) {
      if (!breadCrumbManager) {
        breadCrumbManager = new window.BreadCrumbManager(window.PIGEON_CONFIG);
      }
      breadCrumbManager.init();
    }

    spawnPigeons(currentCount, currentRenderer);
  }

  function deactivateExtension() {
    if (!extensionActive) return;
    extensionActive = false;

    pigeons.forEach(p => p.destroy());
    pigeons = [];

    if (breadCrumbManager) breadCrumbManager.destroy();
    removeDebugOverlay();
  }

  function setExtensionEnabled(enabled) {
    extensionEnabled = enabled;
    if (extensionEnabled) {
      activateExtension();
    } else {
      deactivateExtension();
    }
  }

  function updateDebugOverlay() {
    if (!showZones) {
      removeDebugOverlay();
      return;
    }

    if (!debugOverlay) {
      if (!document.body) return; // Wait for body
      debugOverlay = document.createElementNS("http://www.w3.org/2000/svg", "svg");
      debugOverlay.style.position = 'fixed';
      debugOverlay.style.left = '0';
      debugOverlay.style.top = '0';
      debugOverlay.style.pointerEvents = 'none';
      debugOverlay.style.zIndex = '2147483646';
      debugOverlay.style.overflow = 'visible';
      document.body.appendChild(debugOverlay);
    }

    debugOverlay.setAttribute("width", window.innerWidth);
    debugOverlay.setAttribute("height", window.innerHeight);
    debugOverlay.innerHTML = '';

    const createCircle = (cx, cy, radius, color, fillOpacity = "0.05") => {
      const circle = document.createElementNS("http://www.w3.org/2000/svg", "circle");
      circle.setAttribute("cx", cx);
      circle.setAttribute("cy", cy);
      circle.setAttribute("r", radius);
      circle.setAttribute("fill", color);
      circle.setAttribute("fill-opacity", fillOpacity);
      circle.setAttribute("stroke", color);
      circle.setAttribute("stroke-width", "1");
      return circle;
    };

    const { ZONES, BREAD_CRUMBS } = window.PIGEON_CONFIG;
    const mouse = window.MouseTracker.getPosition();
    debugOverlay.appendChild(createCircle(mouse.x, mouse.y, ZONES.STALK, "#AAA"));
    debugOverlay.appendChild(createCircle(mouse.x, mouse.y, ZONES.RETREAT, "#FFA500"));
    debugOverlay.appendChild(createCircle(mouse.x, mouse.y, ZONES.ESCAPE, "#FF0000"));

    if (breadCrumbManager) {
      for (const crumb of breadCrumbManager.getDebugCrumbs()) {
        const screenY = window.innerHeight - crumb.y;
        debugOverlay.appendChild(createCircle(crumb.x, screenY, BREAD_CRUMBS.ATTRACTION_RADIUS, "#B8860B"));
        debugOverlay.appendChild(createCircle(crumb.x, screenY, BREAD_CRUMBS.EAT_RADIUS, "#8B4513", "0.18"));
      }
    }
  }

  function init() {
    // Load initial settings
    chrome.storage.local.get(['extensionEnabled', 'pigeonCount', 'showZones', 'renderer'], (result) => {
      console.log('Pigeons!!!! Initial settings loaded:', result);
      if (result.pigeonCount !== undefined) currentCount = result.pigeonCount;
      if (result.showZones !== undefined) showZones = result.showZones;
      if (result.renderer !== undefined) currentRenderer = result.renderer;
      setExtensionEnabled(result.extensionEnabled !== false);
    });
  }

  if (document.readyState === 'complete' || document.readyState === 'interactive') {
    init();
  } else {
    window.addEventListener('DOMContentLoaded', init);
  }

  // Listen for messages from popup
  chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
    console.log('Pigeons!!!! Message received:', message);
    if (message.type === 'TOGGLE_ZONES') {
      showZones = message.enabled;
    } else if (message.type === 'TOGGLE_EXTENSION') {
      setExtensionEnabled(message.enabled);
    } else if (message.type === 'RELOAD') {
      currentCount = message.count;
      currentRenderer = message.renderer;
      spawnPigeons(currentCount, currentRenderer);
    }
  });

  chrome.storage.onChanged.addListener((changes, areaName) => {
    if (areaName === 'local' && changes.extensionEnabled) {
      setExtensionEnabled(changes.extensionEnabled.newValue !== false);
    }
  });

  let lastTime = performance.now();

  function tick(currentTime) {
    if (!currentTime) currentTime = performance.now();
    const dt = (currentTime - lastTime) / 16.67;
    lastTime = currentTime;
    const cappedDt = Math.max(0, Math.min(dt, 3.0));

    if (extensionActive) {
      if (breadCrumbManager) breadCrumbManager.update(cappedDt);
      updateDebugOverlay();

      try {
        for (const p of pigeons) {
          p.update(cappedDt);
        }
      } catch (e) {
        console.error('Error in pigeon tick loop:', e);
      }
    }
    
    requestAnimationFrame(tick);
  }

  requestAnimationFrame(tick);
})();
