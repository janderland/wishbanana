import { select, selectMany, fadeIn, hide, offMouseDown, onClick, onEnter, onMouseDown, onReady, setHtml, setHtmlMany, show } from './dom.js';
import { PageManager } from './state.js';
import { Animations } from './animations.js';
import { Game } from './game.js';

onReady(() => {
  const mainPages = new PageManager(selectMany('body > div.page'));
  mainPages.switch('menu');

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

  onClick(select('#storyToMenu'), () => {
    mainPages.switch('menu');
  });

  const gamePages = new PageManager(selectMany('div#game div.state'));
  const animations = new Animations();
  let game: Game | null = null;
  let winClicks = 1;

  const updateYourClicks = (yourClicks: number) => {
    animations.updateYourProgress(yourClicks / winClicks);
  };

  const updateTheirClicks = (theirClicks: number) => {
    animations.updateTheirProgress(theirClicks / winClicks);
  };

  const playingMouseDown = () => {
    if (game) {
      game.click();
      animations.flash();
      updateYourClicks(game.count);
    }
  };

  const initNewGame = (name: string) => {
    game = new Game(name);

    game.onConnected = () => {
      setHtml(select('#matching > h2'), 'matching...');
    };

    game.onWinCount = (count) => {
      console.log('win count ' + count);
      winClicks = count;
      if (winClicks < 1) {
        winClicks = 1;
      }
    };

    game.onMatched = (opponentName) => {
      setHtmlMany(selectMany('.theirName'), opponentName);
      gamePages.switch('counting');
    };

    game.onCountDown = (value) => {
      setHtml(select('#count > h1'), value.toString());
    };

    game.onPlaying = () => {
      gamePages.switch('playing');
    };

    game.onClickCount = (yourClicks, theirClicks) => {
      updateYourClicks(yourClicks);
      updateTheirClicks(theirClicks);
    };

    game.onGameOver = (youWon) => {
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

    if (game !== null) {
      game.quit();
      game = null;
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
