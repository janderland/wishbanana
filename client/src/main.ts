import * as dom from './dom.js';
import { PageManager } from './page.js';
import { Animations } from './animations.js';
import { Game } from './game.js';

dom.onReady(() => {
  const mainPages = new PageManager(dom.selectMany('body > div.page'));
  mainPages.switch('menu');

  dom.onClick(dom.select('#menuToStory'), () => {
    mainPages.switch('story');
  });

  dom.onClick(dom.select('#menuToGame'), () => {
    mainPages.switch('game');
  });

  dom.onClick(dom.select('#openHelp'), (event) => {
    event.stopPropagation();
    dom.select('#helpModal')?.classList.add('is-visible');
    dom.select('#tint')?.classList.add('is-visible');

    dom.onClick(
      dom.select('body'),
      () => {
        dom.select('#helpModal')?.classList.remove('is-visible');
        dom.select('#tint')?.classList.remove('is-visible');
      },
      { once: true },
    );
  });

  dom.onClick(dom.select('#storyToMenu'), () => {
    mainPages.switch('menu');
  });

  const gamePages = new PageManager(dom.selectMany('div#game div.state'));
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
      dom.setHtml(dom.select('#matching > h2'), 'matching...');
    };

    game.onWinCount = (count) => {
      console.log('win count ' + count);
      winClicks = count;
      if (winClicks < 1) {
        winClicks = 1;
      }
    };

    game.onMatched = (opponentName) => {
      dom.setHtmlMany(dom.selectMany('.theirName'), opponentName);
      gamePages.switch('counting');
    };

    game.onCountDown = (value) => {
      dom.setHtml(dom.select('#count > h1'), value.toString());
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
          dom.show(dom.select('#youWin'));
        } else {
          dom.show(dom.select('#youLose'));
        }
        dom.fadeIn(dom.select('#gameOverBanner'));
      });
      dom.offMouseDown(playingMouseDown);
    };
  };

  mainPages.beforeShow('game', () => {
    gamePages.switch('naming');
  });
  mainPages.child('game', gamePages);

  gamePages.afterShow('naming', () => {
    dom.select('input#name')?.focus();
  });

  gamePages.beforeShow('matching', () => {
    dom.setHtml(dom.select('#matching > h2'), 'connecting...');
  });

  gamePages.beforeShow('counting', () => {
    dom.setHtml(dom.select('#count > h1'), '');
  });

  gamePages.beforeShow('playing', () => {
    dom.onMouseDown(playingMouseDown);

    dom.hide(dom.select('#youWin'));
    dom.hide(dom.select('#youLose'));
    dom.hide(dom.select('#gameOverBanner'));

    animations.reset();
    animations.attachResizeHandler();
  });

  gamePages.beforeHide('playing', () => {
    dom.offMouseDown(playingMouseDown);
    animations.detachResizeHandler();

    if (game !== null) {
      game.quit();
      game = null;
    }
  });

  dom.onClick(dom.select('button#gameToMenu'), (event) => {
    mainPages.switch('menu');
    event.stopPropagation();
  });

  dom.onEnter(dom.select('input#name'), () => {
    dom.select('button#namingDone')?.click();
  });

  dom.onClick(dom.select('button#namingDone'), () => {
    const nameInput = dom.select('input#name') as HTMLInputElement;
    const name = nameInput.value;
    dom.setHtmlMany(dom.selectMany('.yourName'), name);

    initNewGame(name);

    gamePages.switch('matching');
  });

  dom.onClick(dom.select('#playAgain'), () => {
    gamePages.switch('naming');
  });
});
