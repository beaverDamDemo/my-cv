(function () {
  'use strict';

  const TIMING = {
    bgr: 9000,
    marbleDrop: 1,
    marbleSlide: 0.6,
    marbleSlideDelay: 0.28,
    marbleFallDown: 0.3,
    marbleFade: 1,
    lastMarbleDuration: 2,
    closeButtonDelay: 3300,
    // If the background SVG hasn't arrived by then, start the marbles anyway.
    svgLoadTimeout: 5000,
  };

  // Marble geometry in #wrapper pixels (before the whole page is scaled to the window).
  // Start position must match `.marble` in styles.css.
  const MARBLE = {
    size: 134,
    startLeft: 400,
    startTop: -150,
    cvDropDistance: 652,
  };

  // Height of the animated scene (background SVG), see #wrapper in styles.css.
  const SCENE_WIDTH = 1024;
  const SCENE_HEIGHT = 770;
  const CV_BOTTOM_MARGIN = 15;

  // Plain DOM helpers below: they are also used by the no-animation fallback.

  /**
   * How much the CV has to shrink so all of it fits on the screen without
   * scrolling (1 = full size, never enlarged). On a desktop that is limited by
   * the screen height; on a portrait phone the screen is tall enough for the
   * full-size CV.
   */
  function getCvFitScale() {
    const main = document.querySelector('main');
    if (!main || !main.offsetHeight) return 1;
    // The page scale, by the same rule as ResizeToFullWindow.js (scene fits the
    // screen). Computed here, so it doesn't matter whether that script has
    // already rescaled the page for the current window size.
    const screenWidth = document.documentElement.clientWidth || window.innerWidth;
    const screenHeightPx = document.documentElement.clientHeight || window.innerHeight;
    const pageScale = Math.min(screenWidth / SCENE_WIDTH, screenHeightPx / SCENE_HEIGHT);
    // Visible screen height, in #wrapper pixels.
    const screenHeight = screenHeightPx / pageScale;
    // offset* values ignore transforms, so these are the full-size CV's values.
    const available = screenHeight - main.offsetTop - CV_BOTTOM_MARGIN;
    return Math.max(0.1, Math.min(1, available / main.offsetHeight));
  }

  /**
   * #wrapper is as tall as the scene, or as tall as the shown CV (at cvScale)
   * if that hangs below the scene, e.g. on a portrait phone.
   */
  function setWrapperHeight(cvScale) {
    const wrapper = document.getElementById('wrapper');
    const main = document.querySelector('main');
    if (!wrapper) return;
    let height = SCENE_HEIGHT;
    if (cvScale && main) {
      height = Math.max(
        SCENE_HEIGHT,
        Math.ceil(main.offsetTop + main.offsetHeight * cvScale + CV_BOTTOM_MARGIN),
      );
    }
    wrapper.style.height = height + 'px';
  }

  /** Show the whole CV shrunk to fit the screen, top edge in place, centered. */
  function fitCvToScreen() {
    const main = document.querySelector('main');
    if (!main) return;
    const scale = getCvFitScale();
    if (window.TweenMax) {
      // GSAP owns <main>'s transform during the animation, so let it set this too.
      TweenMax.set(main, { x: 0, y: 0, scale, transformOrigin: '50% 0' });
    } else {
      main.style.transformOrigin = '50% 0';
      main.style.transform = 'scale(' + scale + ')';
    }
    setWrapperHeight(scale);
  }

  /**
   * Last-resort fallback: show the CV immediately, without any animation.
   * Plain DOM only, because it must also work when jQuery failed to load.
   */
  function showCvWithoutAnimation(reason) {
    console.error('[my-cv] Animation unavailable, showing CV directly.', reason);
    const loader = document.getElementById('loader');
    const wrapper = document.getElementById('wrapper');
    const marbles = document.getElementById('marblesWrapper');
    const main = document.querySelector('main');
    if (loader) loader.classList.remove('active');
    if (wrapper) wrapper.classList.remove('overlayed');
    if (marbles) marbles.classList.add('hidden');
    if (main) {
      // Drop any half-finished marble transform / circle crop.
      main.removeAttribute('style');
      main.classList.add('active');
    }
    fitCvToScreen();
    // Refit when the page gets its scale (ResizeToFullWindow.js loads after
    // this script) or is resized, and when the custom font arrives (it changes
    // the CV's height).
    window.addEventListener('pagescaled', fitCvToScreen);
    if (document.fonts && document.fonts.ready) {
      document.fonts.ready.then(fitCvToScreen, () => {});
    }
  }

  // The libraries come from CDNs; if any of them is missing, skip the animation.
  const missingLibs = [
    typeof window.jQuery === 'undefined' && 'jQuery',
    typeof window.Snap === 'undefined' && 'Snap.svg',
    typeof window.TweenMax === 'undefined' && 'GSAP (TweenMax)',
  ].filter(Boolean);

  if (missingLibs.length) {
    showCvWithoutAnimation('Missing libraries: ' + missingLibs.join(', '));
    return;
  }

  const $main = $('main');
  const $toggleFontButton = $('#toggle-font-button');
  const $marblesWrapper = $('#marblesWrapper');
  const $closeButton = $('.closeButton');
  const $monster = $('.monster');
  const $replayEnvelope = $('.replay-envelope');
  const $body = $('body');

  // The system setting "reduce motion" (Windows: Animation effects off,
  // iOS/Android: Reduce motion / Remove animations): skip to the end states.
  const reducedMotion =
    window.matchMedia &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  /**
   * Show or hide a control. Hidden ones are also disabled, so the keyboard
   * (Tab) and screen readers skip them.
   */
  function showCloseButton(shown) {
    $closeButton.toggleClass('hidden', !shown).prop('disabled', !shown);
  }
  function showToggleFontButton(shown) {
    $toggleFontButton.toggleClass('active', shown).prop('disabled', !shown);
  }
  function setFontMode(on) {
    $body.toggleClass('font-mode', on);
    $toggleFontButton
      .toggleClass('selected-option-b', on)
      .attr('aria-pressed', on ? 'true' : 'false');
  }

  /* ---------------------------------------------------------------------- */
  /* Background                                                             */
  /* ---------------------------------------------------------------------- */

  const s = Snap('#backgroundImage');
  let animationStarted = false;
  const svgTimeout = setTimeout(() => {
    console.warn('[my-cv] Background SVG is taking too long, starting without it.');
    startAnimation();
  }, TIMING.svgLoadTimeout);

  try {
    Snap.load('assets/images/background-01.svg', onSVGLoaded);
  } catch (err) {
    console.error('[my-cv] Could not request background SVG.', err);
    clearTimeout(svgTimeout);
    startAnimation();
  }

  function onSVGLoaded(data) {
    clearTimeout(svgTimeout);

    // Snap.load calls back even on 404 / network errors, so check what we got.
    if (data && typeof data.select === 'function' && data.select('rect#bgr')) {
      try {
        s.append(data);
        // The slow day/night colour fade is motion too.
        if (!reducedMotion) animateBgr();
      } catch (err) {
        console.error('[my-cv] Background animation failed.', err);
      }
    } else {
      console.error('[my-cv] Background SVG failed to load or is invalid.');
    }

    // No-op if the timeout already started it; the background just appears late.
    startAnimation();
  }

  function startAnimation() {
    if (animationStarted) return;
    animationStarted = true;

    // Wait for the custom font, otherwise the marbles would briefly show the fallback font.
    const fontsReady =
      document.fonts && document.fonts.ready ? document.fonts.ready : Promise.resolve();

    fontsReady
      .catch(() => {})
      .then(() => {
        $('#loader').removeClass('active');
        $('#wrapper').removeClass('overlayed');
        try {
          buildMarbleCopies();
          animateMarbles();
        } catch (err) {
          showCvWithoutAnimation(err);
        }
      });
  }

  function animateBgr() {
    const bgr = Snap.select('rect#bgr');
    // The lamp lights are decorative; animate them only if they exist.
    const lights = [
      Snap.select('#kandelaber #light'),
      Snap.select('#kandelaber #light-2'),
    ].filter(Boolean);
    const origColor = bgr.attr('fill');
    const origLightColors = lights.map((light) => light.attr('fill'));

    bgr.animate({ fill: '#333' }, TIMING.bgr);
    lights.forEach((light) => light.animate({ fill: '#8deff9' }, TIMING.bgr));

    setTimeout(() => {
      bgr.animate({ fill: origColor }, TIMING.bgr);
      lights.forEach((light, i) =>
        light.animate({ fill: origLightColors[i] }, TIMING.bgr),
      );
    }, TIMING.bgr);

    setTimeout(startLoop, 2 * TIMING.bgr);

    function startLoop() {
      setTimeout(() => {
        bgr.animate({ fill: '#333' }, TIMING.bgr);
        setTimeout(() => {
          bgr.animate({ fill: origColor }, TIMING.bgr);
        }, TIMING.bgr);
        startLoop();
      }, 2 * TIMING.bgr);
    }
  }

  /* ---------------------------------------------------------------------- */
  /* Marbles                                                                */
  /*                                                                        */
  /* The decorative marbles hold a shrunken live copy of the CV HTML, and   */
  /* the last "marble" is the real <main> itself: shrunk and cropped to a   */
  /* circle, then grown back to full size. No screenshot is involved.       */
  /* ---------------------------------------------------------------------- */

  let marbleTimelines = [];

  /** Put a shrunken copy of the current CV into every decorative marble. */
  function buildMarbleCopies() {
    const cvWidth = $main.outerWidth();
    const html = $main.html();

    $('.marble').each(function () {
      const $copy = $('<div class="marble-cv" aria-hidden="true"></div>')
        .html(html)
        .css({
          width: cvWidth + 'px',
          transform: `scale(${MARBLE.size / cvWidth})`,
        });
      $(this).empty().append($copy);
    });
  }

  /** Crop the CV to its top part with rounded corners (a circle when radius = width / 2). */
  function setCvClip(bottom, radius) {
    const value = `inset(0px 0px ${bottom}px 0px round ${radius}px)`;
    $main[0].style.clipPath = value;
    $main[0].style.webkitClipPath = value;
  }

  /** Where and how small the CV has to be to look like a marble at the marble start position. */
  function getCvMarbleState() {
    const main = $main[0];
    // offset* values ignore transforms and clip-path, so these are the CV's real layout values.
    const width = main.offsetWidth;
    const radius = width / 2;
    const startCenterX =
      $marblesWrapper[0].offsetLeft + MARBLE.startLeft + MARBLE.size / 2;
    const startCenterY = MARBLE.startTop + MARBLE.size / 2;

    return {
      scale: MARBLE.size / width,
      x: startCenterX - (main.offsetLeft + radius),
      y: startCenterY - (main.offsetTop + radius),
      origin: `${radius}px ${radius}px`,
      radius,
      // Crop away everything below the top square, so the circle shows the top of the CV.
      clipBottom: Math.max(0, main.offsetHeight - width),
    };
  }

  window.resetMarbles = function () {
    marbleTimelines.forEach((tl) => tl.kill());
    marbleTimelines = [];

    $('.marble')
      .removeClass('hidden')
      .each(function () {
        TweenMax.set(this, {
          left: MARBLE.startLeft,
          top: MARBLE.startTop,
          rotation: 0,
          scaleX: 1,
          scaleY: 1,
          opacity: 1,
        });
      });

    const state = getCvMarbleState();
    TweenMax.set($main[0], {
      x: state.x,
      y: state.y,
      scale: state.scale,
      transformOrigin: state.origin,
    });
    setCvClip(state.clipBottom, state.radius);
  };

  window.animateMarbles = function () {
    // Always start from a clean state, also when a restart arrives mid-animation.
    $main.removeClass('active');
    showCloseButton(false);
    cvRevealed = false;
    setWrapperHeight(null);
    window.scrollTo(0, 0);
    resetMarbles();

    const $marbles = $('.marble');
    $marbles.each(function (index) {
      marbleTimelines.push(animateDecorativeMarble(this, index));
    });
    marbleTimelines.push(animateCvMarble($marbles.length));

    if (reducedMotion) {
      // Jump every timeline to its end; that also runs onCvRevealed.
      marbleTimelines.forEach((tl) => tl.progress(1));
    }
  };

  /** The real CV: falls as a marble, then grows into the full page. */
  function animateCvMarble(delay) {
    const main = $main[0];
    const state = getCvMarbleState();
    const clip = { bottom: state.clipBottom, radius: state.radius };
    // Grow into the CV shrunk to fit the screen. The transform origin is the
    // centre of the CV's top square (see getCvMarbleState), so move up by what
    // the shrinking takes off above it, to keep the CV's top edge in place.
    // Measured when the growing starts, not now: the custom font or the window
    // size may still change before then.
    const grow = { scale: 1, y: 0 };
    function measureGrowTarget() {
      grow.scale = getCvFitScale();
      grow.y = -state.radius * (1 - grow.scale);
      setWrapperHeight(grow.scale);
    }
    const tl = new TimelineMax({ delay });

    tl.to(main, TIMING.marbleDrop, {
      y: state.y + MARBLE.cvDropDistance,
      ease: Bounce.easeOut,
      onStart: () => $main.addClass('active'),
    })
      .addLabel('grow')
      // Make room below the scene for the CV that is about to grow.
      .call(measureGrowTarget, null, null, 'grow')
      // Function-based values: GSAP reads them when this tween starts, i.e. right
      // after measureGrowTarget has run.
      .to(
        main,
        TIMING.lastMarbleDuration,
        { x: 0, y: () => grow.y, scale: () => grow.scale },
        'grow',
      )
      .to(
        clip,
        TIMING.lastMarbleDuration,
        {
          bottom: 0,
          radius: 0,
          onUpdate: () => setCvClip(clip.bottom, clip.radius),
        },
        'grow',
      )
      .call(onCvRevealed);

    return tl;
  }

  let cvRevealed = false;

  function onCvRevealed() {
    cvRevealed = true;
    // Same look as the end of the animation, with a simpler origin for refitting later.
    fitCvToScreen();
    $main[0].style.clipPath = '';
    $main[0].style.webkitClipPath = '';
    showCloseButton(true);
    showToggleFontButton(true);
  }

  /** The decorative marbles: fall, squash and bounce, roll right, drop off and fade. */
  function animateDecorativeMarble(el, delay) {
    const $this = $(el);
    const tl = new TimelineMax();
    // Split the drop: fast fall to the ground, then squash and bounce.
    const dropFast = TIMING.marbleDrop * 0.7;

    tl.to($this, dropFast, {
      top: '+=650px',
      ease: Power2.easeIn,
      delay,
    })
      // SQUASH AND BOUNCE ANIMATION (triggered exactly when marble touches ground)
      // First squash (on ground)
      .to($this, 0.12, {
        scaleX: 1.35,
        scaleY: 0.7,
        transformOrigin: '50% 50%',
        ease: Power1.easeIn,
      })
      .to($this, 0.12, {
        scaleX: 1.0,
        scaleY: 1.0,
        transformOrigin: '50% 50%',
        ease: Power1.easeOut,
      })
      // Small bounce up
      .to($this, 0.18, {
        top: '-=38px',
        ease: Power2.easeOut,
      })
      // Fall back down
      .to($this, 0.18, {
        top: '+=38px',
        ease: Power2.easeIn,
      })
      // Continue with a few more squash bounces (diminishing)
      .to($this, 0.09, {
        scaleX: 1.18,
        scaleY: 0.82,
        transformOrigin: '50% 50%',
        ease: Power1.easeIn,
      })
      .to($this, 0.09, {
        scaleX: 1.0,
        scaleY: 1.0,
        transformOrigin: '50% 50%',
        ease: Power1.easeOut,
      })
      .to($this, 0.07, {
        scaleX: 1.08,
        scaleY: 0.92,
        transformOrigin: '50% 50%',
        ease: Power1.easeIn,
      })
      .to($this, 0.07, {
        scaleX: 1.0,
        scaleY: 1.0,
        transformOrigin: '50% 50%',
        ease: Power1.easeOut,
      })
      // Slide to the right
      .to($this, TIMING.marbleSlide, {
        left: '+=305px',
        rotation: '+=255',
        ease: Power1.easeOut,
        delay: TIMING.marbleSlideDelay - 0.25,
      })
      // Then fall down after reaching the right position
      .to($this, TIMING.marbleFallDown, {
        top: '+=105px',
        rotation: '+=45',
        ease: Power2.easeIn,
      })
      // Fade out
      .to($this, TIMING.marbleFade, {
        ease: Power4.easeIn,
        css: {
          opacity: 0,
          left: '+=4px',
        },
      });

    return tl;
  }

  /* ---------------------------------------------------------------------- */
  /* Buttons, replay                                                        */
  /* ---------------------------------------------------------------------- */

  window.addEventListener('message', (event) => {
    /**
     * !this is used for when hosting this my-cv within iframe in my landing-page
     */
    if (event.data && event.data.type === 'restart') {
      replay();
    }
  });

  $closeButton.on('click', function () {
    $main.removeClass('active');
    $monster.addClass('active');
    showCloseButton(false);
    showToggleFontButton(false);
    $marblesWrapper.addClass('hidden');
    cvRevealed = false;
    setWrapperHeight(null);
    window.scrollTo(0, 0);

    // With reduced motion there is no monster walk to wait for.
    setTimeout(showReplayEnvelope, reducedMotion ? 300 : TIMING.closeButtonDelay);
  });

  function showReplayEnvelope() {
    $monster.removeClass('active');
    $replayEnvelope.addClass('active');
    // The close button that had the focus is gone; continue at the replay button.
    $('#replay-button').trigger('focus');
  }

  $toggleFontButton.on('click', function (e) {
    e.preventDefault();
    setFontMode(!$body.hasClass('font-mode'));
    // The other font changes the CV's height (also caught by the ResizeObserver
    // below; this covers browsers without it).
    if (cvRevealed) fitCvToScreen();
  });

  // Window resized or phone rotated: refit the CV to the new screen height.
  window.addEventListener('pagescaled', () => {
    if (cvRevealed) fitCvToScreen();
  });
  // The CV's own size changed while it is shown, e.g. the custom font arrived
  // late or the other font was chosen. (Its transform doesn't count as a resize.)
  if (window.ResizeObserver) {
    new ResizeObserver(() => {
      if (cvRevealed) fitCvToScreen();
    }).observe($main[0]);
  }

  function replay() {
    $replayEnvelope.removeClass('active');
    $marblesWrapper.removeClass('hidden');
    showToggleFontButton(false);
    $toggleFontButton.removeClass('hidden');
    setFontMode(false);
    try {
      animateMarbles();
    } catch (err) {
      showCvWithoutAnimation(err);
    }
  }

  $('#replay-button').on('click', function () {
    replay();
  });
})();
