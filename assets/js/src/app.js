(function () {
  'use strict';

  const TIMING = {
    bgr: 9000,
    marbleDrop: 1,
    marbleSlide: 0.6,
    marbleSlideDelay: 0.28,
    marbleFallDown: 0.3,
    marbleFade: 1,
    lastMarbleScale: 6.25,
    lastMarbleDuration: 2,
    closeButtonDelay: 3300,
    // If the background SVG hasn't arrived by then, start the marbles anyway.
    svgLoadTimeout: 5000,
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
    if (main) main.classList.add('active');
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

    $('#loader').removeClass('active');
    $('#wrapper').removeClass('overlayed');
    try {
      animateMarbles();
    } catch (err) {
      showCvWithoutAnimation(err);
    }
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

  window.resetMarbles = function () {
    const $marbles = $('.marble');

    $marbles.each(function () {
      $(this).removeClass('hidden');
      TweenMax.to($(this), 0, {
        borderRadius: '50%',
        height: '128px',
        scale: '1',
        opacity: '1',
        left: '400px',
        top: '-150px',
        rotation: 0,
        transform: 'rotate(0deg)',
      });
    });
  };

  window.animateMarbles = function () {
    const $marbles = $('.marble');

    $marbles.each(function (index) {
      moveMarble(index, index);
    });

    function moveMarble(index, delay) {
      const $this = $(`.marble:nth-of-type(${index + 1})`);
      const tl = new TimelineMax();

      if (index === $marbles.length - 1) {
        const containerWidth = $('#marblesWrapper').width();
        const marbleWidth = $this.width();
        const centerX = (containerWidth - marbleWidth) / 2;

        tl.to($this, TIMING.marbleDrop, {
          top: '+=652px',
          ease: Bounce.easeOut,
          delay,
        }).to($this, TIMING.lastMarbleDuration, {
          css: {
            borderRadius: 0,
            height: '136px',
            backgroundRepeat: 'no-repeat',
            transform: `scale(${TIMING.lastMarbleScale})`,
            top: '372px',
            left: `${centerX}px`,
            transformOrigin: '50% 50%',
          },
          onComplete: () => {
            $('main').addClass('active');
            $('.marble__last').addClass('last-marble-hiding');
            $('.closeButton').removeClass('hidden');
            $('#toggle-font-button').addClass('active');
          },
        });
      } else {
        // Split the drop: fast fall to just above ground, then squash, then finish drop with bounce
        const dropFast = TIMING.marbleDrop * 0.7;
        const dropBounce = TIMING.marbleDrop * 0.3;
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
          // CONTINUE WITH EXISTING ANIMATION, start 0.3s earlier (overlap)
          // Slide to the right first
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
          // Fade out as before
          .to($this, TIMING.marbleFade, {
            ease: Power4.easeIn,
            css: {
              opacity: 0,
              left: '+=4px',
            },
          });
      }
    }
  };

  window.addEventListener('message', (event) => {
    /**
     * !this is used for when hosting this my-cv within iframe in my landing-page
     */
    if (event.data.type === 'restart') {
      replay();
    }
  });

  const $main = $('main');
  const $toggleFontButton = $('#toggle-font-button');
  const $marblesWrapper = $('#marblesWrapper');
  const $closeButton = $('.closeButton');
  const $monster = $('.monster');
  const $replayEnvelope = $('.replay-envelope');
  const $body = $('body');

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
    if (typeof resetMarbles === 'function') {
      resetMarbles();
    }
  }

  $toggleFontButton.on('click', function (e) {
    e.preventDefault();
    $toggleFontButton.toggleClass('selected-option-b');
    $body.toggleClass('font-mode');
  });

  function replay() {
    $replayEnvelope.removeClass('active');
    $marblesWrapper.removeClass('hidden');
    $toggleFontButton.removeClass('active hidden');
    $body.removeClass('font-mode');
    if (typeof animateMarbles === 'function') {
      try {
        animateMarbles();
      } catch (err) {
        showCvWithoutAnimation(err);
      }
    }
  }

  $('#replay-button').on('click', function () {
    replay();
  });
})();
