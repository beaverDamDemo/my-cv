/**
 * Scales the fixed-size page (#wrapper, 1024 x 1421 px) so it always fits the
 * screen completely: as large as possible without overflowing, limited by the
 * width or the height, whichever runs out first. The page is centered.
 *
 * Plain DOM (no jQuery), so it also works when the jQuery CDN fails.
 */
var ResizeToFullWindow = (function () {
  'use strict';

  var PAGE_WIDTH = 1024;
  var PAGE_HEIGHT = 1421;

  var wrapper = document.getElementById('wrapper');

  function resizeWrapper() {
    if (!wrapper) return;

    // Layout viewport size: pinch-zooming does not change it, so zooming in on
    // a phone magnifies the page instead of making it rescale itself.
    var width = document.documentElement.clientWidth || window.innerWidth;
    var height = document.documentElement.clientHeight || window.innerHeight;

    var scale = Math.min(width / PAGE_WIDTH, height / PAGE_HEIGHT);

    // Origin is the top-left corner (see #wrapper in styles.css); the translate
    // runs in scaled coordinates, so -50% always centers the scaled page.
    wrapper.style.transform = 'scale(' + scale + ') translate(-50%, -50%)';
  }

  function debounce(func, wait) {
    var timeout;
    return function () {
      clearTimeout(timeout);
      timeout = setTimeout(func, wait);
    };
  }

  resizeWrapper();
  // Covers window resizing, browser zoom (Ctrl +/-) and phone rotation.
  window.addEventListener('resize', debounce(resizeWrapper, 50));

  return {
    scale: resizeWrapper,
  };
})();
