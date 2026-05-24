(function() {
  'use strict';

  class SVGRenderer {
    constructor() {
      this.container = null;
      this.flipWrapper = null;
      this.innerBody = null;
      this.currentState = null;
    }

    init() {
      this.injectStyles();
      this.createDOM();
    }

    injectStyles() {
      if (document.getElementById('pigeon-styles-svg')) return;
      const style = document.createElement('style');
      style.id = 'pigeon-styles-svg';
      style.textContent = `
        .pigeon-ext-svg-container {
          position: fixed;
          bottom: 0;
          z-index: 2147483647;
          pointer-events: none;
          user-select: none;
          width: ${window.PIGEON_CONFIG.DIMENSIONS.WIDTH}px;
          height: ${window.PIGEON_CONFIG.DIMENSIONS.HEIGHT}px;
          will-change: transform, left, bottom;
          display: block !important;
          visibility: visible !important;
          opacity: 1 !important;
        }
        .pigeon-ext-svg-flip {
          display: inline-block;
          width: 100%;
          height: 100%;
        }
        .pigeon-ext-svg-inner {
          display: inline-block;
          transform-origin: bottom center;
        }
        .pigeon-ext-svg-inner.walking { animation: pgn-bob 0.22s ease-in-out infinite alternate; }
        .pigeon-ext-svg-inner.pecking { animation: pgn-peck 0.38s ease-in-out infinite; }
        .pigeon-ext-svg-inner.flying  { animation: pgn-fly 0.12s ease-in-out infinite alternate; }
        .pigeon-ext-svg-inner.pausing { animation: none; }
        .pigeon-ext-svg-inner.shaking { animation: pgn-shake 0.1s ease-in-out infinite alternate; }

        @keyframes pgn-bob {
          from { transform: translateY(0px); }
          to   { transform: translateY(-5px); }
        }
        @keyframes pgn-peck {
          0%   { transform: rotate(0deg)  translateY(0px); }
          35%  { transform: rotate(22deg) translateY(4px); }
          65%  { transform: rotate(0deg)  translateY(0px); }
          100% { transform: rotate(0deg)  translateY(0px); }
        }
        @keyframes pgn-fly {
          from { transform: translateY(0px) rotate(-5deg); }
          to   { transform: translateY(-15px) rotate(5deg); }
        }
        @keyframes pgn-shake {
          from { transform: rotate(-10deg); }
          to   { transform: rotate(10deg); }
        }
      `;
      (document.head || document.documentElement).appendChild(style);
    }

    createDOM() {
      if (!document.body) {
        setTimeout(() => this.createDOM(), 100);
        return;
      }

      this.container = document.createElement('div');
      this.container.className = 'pigeon-ext-svg-container';

      this.flipWrapper = document.createElement('div');
      this.flipWrapper.className = 'pigeon-ext-svg-flip';

      this.innerBody = document.createElement('div');
      this.innerBody.className = 'pigeon-ext-svg-inner walking';
      this.innerBody.innerHTML = window.PIGEON_SVG;

      this.flipWrapper.appendChild(this.innerBody);
      this.container.appendChild(this.flipWrapper);
      document.body.appendChild(this.container);
    }

    onStateChange(newState) {
      if (this.currentState === newState) return;
      this.currentState = newState;
      this.innerBody.className = `pigeon-ext-svg-inner ${newState}`;
    }

    /**
     * @param {number} x 
     * @param {number} y 
     * @param {number} faceDir 
     * @param {string} state
     */
    update(x, y, faceDir, state) {
      if (!this.container) return;

      this.onStateChange(state);

      this.container.style.left = `${Math.round(x)}px`;
      this.container.style.bottom = `${Math.round(y)}px`;
      this.flipWrapper.style.transform = `scaleX(${-faceDir})`;
    }

    destroy() {
      if (this.container && this.container.parentNode) {
        this.container.parentNode.removeChild(this.container);
      }
      this.container = null;
      this.flipWrapper = null;
      this.innerBody = null;
    }
  }

  window.SVGRenderer = SVGRenderer;
})();
