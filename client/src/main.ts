import { select, selectMany, fadeIn, hide, offMouseDown, onClick, onEnter, onMouseDown, onReady, setHtml, setHtmlMany, show } from './dom.js';
import { PageManager } from './state.js';
import { Animations } from './animations.js';
import { Game } from './game.js';

onReady(() => {
  const mainPages = new PageManager(selectMany('body > div.page'));

  // When all images are loaded, switch to the menu page
  mainPages.switch('menu');

  // MENU ----------------------------------------------------------
  onClick(select('#menuToStory'), () => {
    mainPages.switch('story');
  });

  onClick(select('#menuToGame'), () => {
    mainPages.switch('game');
  });

  onClick(select('#openHelp'), (event) => {
    event.stopPropagation();
    select('#helpModal')?.classList.add('visible');
    select('#tint')?.classList.add('visible');

    onClick(
      select('body'),
      () => {
        select('#helpModal')?.classList.remove('visible');
        select('#tint')?.classList.remove('visible');
      },
      { once: true },
    );
  });

  // STORY ---------------------------------------------------------
  onClick(select('#storyToMenu'), () => {
    mainPages.switch('menu');
  });

  // GAME ----------------------------------------------------------
  let WIN_CLICKS = 1;

  const gamePages = new PageManager(selectMany('div#game div.state'));
  const animations = new Animations();
  let g: Game | null = null;

  const updateYourClicks = (yourClicks: number) => {
    animations.updateYourProgress(yourClicks / WIN_CLICKS);
  };

  const updateTheirClicks = (theirClicks: number) => {
    animations.updateTheirProgress(theirClicks / WIN_CLICKS);
  };

  const playingMouseDown = () => {
    if (g) {
      g.click();
      animations.flash();
      updateYourClicks(g.count);
    }
  };

  const initNewGame = (name: string) => {
    g = new Game(name);

    g.onConnected = () => {
      setHtml(select('#matching > h2'), 'matching...');
    };

    g.onWinCount = (count) => {
      console.log('win count ' + count);
      WIN_CLICKS = count;
      if (WIN_CLICKS < 1) {
        WIN_CLICKS = 1;
      }
    };

    g.onMatched = (opponentName) => {
      setHtmlMany(selectMany('.theirName'), opponentName);
      gamePages.switch('counting');
    };

    g.onCountDown = (value) => {
      setHtml(select('#count > h1'), value.toString());
    };

    g.onPlaying = () => {
      gamePages.switch('playing');
    };

    g.onClickCount = (yourClicks, theirClicks) => {
      updateYourClicks(yourClicks);
      updateTheirClicks(theirClicks);
    };

    g.onGameOver = (youWon) => {
      animations.gameOver(youWon, () => {
        if (youWon) {
          show(select('#youWin'));
        } else {
          show(select('#youLose'));
        }
        fadeIn(select('#gameOverBanner'));
      });
      offMouseDown(playingMouseDown);
    };
  };

  mainPages.beforeShow('game', () => {
    gamePages.switch('naming');
  });
  mainPages.child('game', gamePages);

  gamePages.afterShow('naming', () => {
    select('input#name')?.focus();
  });

  gamePages.beforeShow('matching', () => {
    setHtml(select('#matching > h2'), 'connecting...');
  });

  gamePages.beforeShow('counting', () => {
    setHtml(select('#count > h1'), '');
  });

  gamePages.beforeShow('playing', () => {
    onMouseDown(playingMouseDown);

    hide(select('#youWin'));
    hide(select('#youLose'));
    hide(select('#gameOverBanner'));

    animations.reset();
    animations.attachResizeHandler();
  });

  gamePages.beforeHide('playing', () => {
    offMouseDown(playingMouseDown);
    animations.detachResizeHandler();

    if (g !== null) {
      g.quit();
      g = null;
    }
  });

  onClick(select('button#gameToMenu'), (event) => {
    mainPages.switch('menu');
    event.stopPropagation();
  });

  onEnter(select('input#name'), () => {
    select('button#namingDone')?.click();
  });

  onClick(select('button#namingDone'), () => {
    const nameInput = select('input#name') as HTMLInputElement;
    const name = nameInput.value;
    setHtmlMany(selectMany('.yourName'), name);

    initNewGame(name);

    gamePages.switch('matching');
  });

  onClick(select('#playAgain'), () => {
    gamePages.switch('naming');
  });
});
