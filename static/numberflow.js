/* Dependency-free mechanical NumberFlow counter for vanilla JS.
   Follows tabular-nums, decimal alignment, fixed punctuation, reduced-motion snap,
   and non-announcing aria-label semantics. */
(() => {
  const REDUCED_MOTION = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  function formatNumber(value, format) {
    if (value == null || Number.isNaN(Number(value))) return '—';
    const num = Number(value);
    switch (format) {
      case 'int':
        return Math.round(num).toLocaleString('en-US');
      case 'decimal2':
        return num.toFixed(2);
      case 'percent1':
        return `${num.toFixed(1)}%`;
      case 'compact': {
        const abs = Math.abs(num);
        if (abs >= 1_000_000) return `${(num / 1_000_000).toFixed(2)}M`;
        if (abs >= 10_000) return `${(num / 1_000).toFixed(1)}K`;
        return Math.round(num).toLocaleString('en-US');
      }
      default:
        return String(num);
    }
  }

  function tokenize(text) {
    // Split into decimal-aligned tokens: integer digits get negative positional keys
    // relative to the decimal point (e.g. units = i:0, tens = i:1, hundreds = i:2),
    // fractional digits get f:0, f:1..., and punctuation stays static.
    const dotIdx = text.indexOf('.');
    const intEnd = dotIdx === -1 ? text.length : dotIdx;

    let intDigitOrder = 0;
    const intTokens = [];
    for (let idx = intEnd - 1; idx >= 0; idx--) {
      const ch = text[idx];
      if (ch >= '0' && ch <= '9') {
        intTokens.unshift({ key: `i:${intDigitOrder++}`, ch, isDigit: true });
      } else {
        intTokens.unshift({ key: `s:${idx}`, ch, isDigit: false });
      }
    }

    const fracTokens = [];
    let fracDigitOrder = 0;
    for (let idx = intEnd; idx < text.length; idx++) {
      const ch = text[idx];
      if (ch >= '0' && ch <= '9') {
        fracTokens.push({ key: `f:${fracDigitOrder++}`, ch, isDigit: true });
      } else {
        fracTokens.push({ key: `sf:${idx}`, ch, isDigit: false });
      }
    }
    return [...intTokens, ...fracTokens];
  }

  class NumberFlowInstance {
    constructor(el, options = {}) {
      this.el = el;
      this.format = options.format || 'int';
      this.minChars = options.minChars || 0;
      this.currentValue = null;
      this.currentText = '';
      this.tokenMap = new Map();

      this.el.classList.add('nf-root');
      if (this.minChars > 0) {
        this.el.style.minWidth = `${this.minChars}ch`;
      }

      if (options.initialValue !== undefined) {
        this.update(options.initialValue, { immediate: true });
      }
    }

    update(nextValue, { immediate = false } = {}) {
      const nextText = formatNumber(nextValue, this.format);
      if (nextText === this.currentText) return;

      const prevValue = this.currentValue;
      const prevMap = this.tokenMap;
      const direction = (prevValue != null && nextValue != null && Number(nextValue) < Number(prevValue)) ? -1 : 1;

      this.currentValue = nextValue;
      this.currentText = nextText;
      this.el.setAttribute('aria-label', nextText);

      const tokens = tokenize(nextText);
      const nextMap = new Map();
      const reduce = immediate || REDUCED_MOTION() || prevValue === null;

      const fragment = document.createDocumentFragment();
      const animateTracks = [];

      for (const token of tokens) {
        if (!token.isDigit) {
          const sep = document.createElement('span');
          sep.className = 'nf-sep';
          sep.setAttribute('aria-hidden', 'true');
          sep.textContent = token.ch;
          fragment.appendChild(sep);
          continue;
        }

        const prevCh = prevMap.get(token.key);
        const col = document.createElement('span');
        col.className = 'nf-col';
        col.setAttribute('aria-hidden', 'true');

        if (reduce || prevCh === token.ch) {
          const digit = document.createElement('span');
          digit.className = 'nf-digit';
          digit.textContent = token.ch;
          col.appendChild(digit);
        } else {
          const track = document.createElement('span');
          track.className = 'nf-track';

          const oldDigit = document.createElement('span');
          oldDigit.className = 'nf-digit';
          oldDigit.textContent = prevCh ?? '0';

          const newDigit = document.createElement('span');
          newDigit.className = 'nf-digit';
          newDigit.textContent = token.ch;

          if (direction > 0) {
            track.appendChild(oldDigit);
            track.appendChild(newDigit);
            track.style.transform = 'translateY(0%)';
            animateTracks.push({ track, target: 'translateY(-50%)' });
          } else {
            track.appendChild(newDigit);
            track.appendChild(oldDigit);
            track.style.transform = 'translateY(-50%)';
            animateTracks.push({ track, target: 'translateY(0%)' });
          }
          col.appendChild(track);
        }

        nextMap.set(token.key, token.ch);
        fragment.appendChild(col);
      }

      this.tokenMap = nextMap;
      this.el.replaceChildren(fragment);

      if (animateTracks.length) {
        // Force style flush before applying target transform so CSS transition triggers reliably.
        void this.el.offsetHeight;
        requestAnimationFrame(() => {
          for (const item of animateTracks) {
            item.track.classList.add('is-rolling');
            item.track.style.transform = item.target;
          }
        });
      }
    }
  }

  window.NumberFlow = {
    mount(el, options) {
      return new NumberFlowInstance(el, options);
    },
    formatNumber,
  };
})();
