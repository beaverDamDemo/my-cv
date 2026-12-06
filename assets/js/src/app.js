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
        animateBgr();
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
    $closeButton.addClass('hidden');
    resetMarbles();

    const $marbles = $('.marble');
    $marbles.each(function (index) {
      marbleTimelines.push(animateDecorativeMarble(this, index));
    });
    marbleTimelines.push(animateCvMarble($marbles.length));
  };

  /** The real CV: falls as a marble, then grows into the full page. */
  function animateCvMarble(delay) {
    const main = $main[0];
    const state = getCvMarbleState();
    const clip = { bottom: state.clipBottom, radius: state.radius };
    const tl = new TimelineMax({ delay });

    tl.to(main, TIMING.marbleDrop, {
      y: state.y + MARBLE.cvDropDistance,
      ease: Bounce.easeOut,
      onStart: () => $main.addClass('active'),
    })
      .addLabel('grow')
      .to(main, TIMING.lastMarbleDuration, { x: 0, y: 0, scale: 1 }, 'grow')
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

  function onCvRevealed() {
    // Remove transform and crop so the text renders crisply and the page is plain HTML again.
    TweenMax.set($main[0], { clearProps: 'transform,transformOrigin' });
    $main[0].style.clipPath = '';
    $main[0].style.webkitClipPath = '';
    $closeButton.removeClass('hidden');
    $toggleFontButton.addClass('active');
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
    $(this).addClass('hidden');
    $toggleFontButton.removeClass('active');
    $marblesWrapper.addClass('hidden');

    setTimeout(showReplayEnvelope, TIMING.closeButtonDelay);
  });

  function showReplayEnvelope() {
    $monster.removeClass('active');
    $replayEnvelope.addClass('active');
  }

  $toggleFontButton.on('click', function (e) {
    e.preventDefault();
    $toggleFontButton.toggleClass('selected-option-b');
    $body.toggleClass('font-mode');
  });

  function replay() {
    $replayEnvelope.removeClass('active');
    $marblesWrapper.removeClass('hidden');
    $toggleFontButton.removeClass('active hidden selected-option-b');
    $body.removeClass('font-mode');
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
