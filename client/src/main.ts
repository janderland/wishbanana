import { selectOne, selectMany, fadeIn, hide, offMouseDown, onClick, onEnter, onMouseDown, onReady, setHtml, setHtmlMany, show } from './dom.js';
import { PageManager } from './state.js';
import { Animations } from './animations.js';
import { Game } from './game.js';

onReady(() => {
  const mainPages = new PageManager(selectMany('body > div.page'));

  // When all images are loaded, switch to the menu page
  mainPages.switch('menu');

  // MENU ----------------------------------------------------------
  onClick(selectOne('#menuToStory'), () => {
    mainPages.switch('story');
  });

  onClick(selectOne('#menuToGame'), () => {
    mainPages.switch('game');
  });

  onClick(selectOne('#openHelp'), (event) => {
    event.stopPropagation();
    selectOne('#helpModal')?.classList.add('visible');
    selectOne('#tint')?.classList.add('visible');

    onClick(
      selectOne('body'),
      () => {
        selectOne('#helpModal')?.classList.remove('visible');
        selectOne('#tint')?.classList.remove('visible');
      },
      { once: true },
    );
  });

  // STORY ---------------------------------------------------------
  onClick(selectOne('#storyToMenu'), () => {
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
      setHtml(selectOne('#matching > h2'), 'matching...');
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
      setHtml(selectOne('#count > h1'), value.toString());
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
          show(selectOne('#youWin'));
        } else {
          show(selectOne('#youLose'));
        }
        fadeIn(selectOne('#gameOverBanner'));
      });
      offMouseDown(playingMouseDown);
    };
  };

  mainPages.beforeShow('game', () => {
    gamePages.switch('naming');
  });
  mainPages.child('game', gamePages);

  gamePages.afterShow('naming', () => {
    selectOne('input#name')?.focus();
  });

  gamePages.beforeShow('matching', () => {
    setHtml(selectOne('#matching > h2'), 'connecting...');
  });

  gamePages.beforeShow('counting', () => {
    setHtml(selectOne('#count > h1'), '');
  });

  gamePages.beforeShow('playing', () => {
    onMouseDown(playingMouseDown);

    hide(selectOne('#youWin'));
    hide(selectOne('#youLose'));
    hide(selectOne('#gameOverBanner'));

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

  onClick(selectOne('button#gameToMenu'), (event) => {
    mainPages.switch('menu');
    event.stopPropagation();
  });

  onEnter(selectOne('input#name'), () => {
    selectOne('button#namingDone')?.click();
  });

  onClick(selectOne('button#namingDone'), () => {
    const nameInput = selectOne('input#name') as HTMLInputElement;
    const name = nameInput.value;
    setHtmlMany(selectMany('.yourName'), name);

    initNewGame(name);

    gamePages.switch('matching');
  });

  onClick(selectOne('#playAgain'), () => {
    gamePages.switch('naming');
  });
});
