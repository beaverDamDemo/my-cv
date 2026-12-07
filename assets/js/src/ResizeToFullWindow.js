/**
 * Scales the page (#wrapper) so the animated scene (1024 x 770 px, the
 * background SVG) fits the screen completely: as large as possible, limited by
 * the width or the height, whichever runs out first. It is centered
 * horizontally and sits at the top. On a wide desktop screen it fills the
 * height; on a portrait phone it fills the width.
 *
 * After scaling it fires a 'pagescaled' event on window, so app.js can refit
 * the CV to the new screen height.
 *
 * Plain DOM (no jQuery), so it also works when the jQuery CDN fails.
 */
var ResizeToFullWindow = (function () {
  'use strict';

  var SCENE_WIDTH = 1024;
  var SCENE_HEIGHT = 770;

  var wrapper = document.getElementById('wrapper');

  function resizeWrapper() {
    if (!wrapper) return;

    // Layout viewport size: pinch-zooming does not change it, so zooming in on
    // a phone magnifies the page instead of making it rescale itself.
    var width = document.documentElement.clientWidth || window.innerWidth;
    var height = document.documentElement.clientHeight || window.innerHeight;

    var scale = Math.min(width / SCENE_WIDTH, height / SCENE_HEIGHT);
    var left = Math.max(0, (width - SCENE_WIDTH * scale) / 2);

    // Origin is the top-left corner (see #wrapper in styles.css).
    wrapper.style.transform =
      'translate(' + left + 'px, 0) scale(' + scale + ')';

    window.dispatchEvent(new Event('pagescaled'));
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
