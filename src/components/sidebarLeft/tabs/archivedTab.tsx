import {Component} from 'solid-js';
import {render} from 'solid-js/web';
import {FOLDER_ID_ARCHIVE, REAL_FOLDER_ID} from '@appManagers/constants';
import StoriesList from '@components/stories/list';
import {AutonomousDialogList} from '@components/autonomousDialogList/dialogs';
import ButtonMenuToggle from '@components/buttonMenuToggle';
import {getArchiveContextMenuButtons} from '@components/archiveDialogContextMenu';
import {getPluginMenuItems, isToolMenuEntryHidden, type PluginMenuItem} from '@/plugins/menu';
import {fastSmoothScrollToStart} from '@helpers/fastSmoothScroll';
import {i18n} from '@lib/langPack';
import {useSuperTab} from '@components/solidJsTabs/superTabProvider';
import {usePromiseCollector} from '@components/solidJsTabs/promiseCollector';
import type {AppArchivedTab} from '@components/solidJsTabs/tabs';
import {hotReloadGuard} from '@lib/solidjs/hotReloadGuardProvider';

const ArchivedTab: Component = () => {
  const [tab] = useSuperTab<typeof AppArchivedTab>();
  const promiseCollector = usePromiseCollector();

  const filterId: REAL_FOLDER_ID = FOLDER_ID_ARCHIVE;
  const wasFilterId = hotReloadGuard.appDialogsManager.filterId;

  let disposeStories: () => void;
  let resizeStoriesContainer: () => void;
  let autonomousDialogList: AutonomousDialogList;

  const renderStories = () => {
    disposeStories = render(() => {
      return StoriesList({
        foldInto: tab.title,
        setScrolledOn: tab.container,
        getScrollable: () => autonomousDialogList.scrollable.container,
        listenWheelOn: tab.content,
        archive: true,
        offsetX: -64,
        resizeCallback: (callback) => {
          resizeStoriesContainer = callback;
        },
        onExpand: () => {
          const container = autonomousDialogList.scrollable.container;
          tab.container.classList.add('scrolled-start');
          fastSmoothScrollToStart(container, 'y');
        }
      });
    }, storiesListContainer);
  };

  const appendMenu = () => {
    const buttons = getArchiveContextMenuButtons();

    // * the same plugin rows the top-left tools menu has, so the panel is one
    // * tap away from here too
    const pluginItems = getPluginMenuItems().map((item) => ({...item}));
    if(pluginItems.length) {
      const settingsIndex = buttons.findIndex((button) => button.id === 'archive:settings');
      buttons.splice(settingsIndex >= 0 ? settingsIndex : buttons.length, 0, ...pluginItems);
    }

    // * ButtonMenuToggle runs `verify` on every open: a row the plugin's hide
    // * list names disappears here just as it does in the main menu
    for(const button of buttons) {
      const id = button.id != null ? String(button.id) : '';
      if(!id || (button as PluginMenuItem).hideable === false) continue;
      const verify = button.verify;
      button.verify = async() => {
        if(isToolMenuEntryHidden(id)) return false;
        return verify ? !!(await verify()) : true;
      };
    }

    const buttonMenu = ButtonMenuToggle({
      icon: 'more',
      buttonOptions: {ariaLabel: 'MultiAccount.More'},
      buttons,
      direction: 'bottom-left'
    });

    tab.header.append(buttonMenu);
  };

  // вообще, так делать нельзя, но нет времени чтобы переделать главный чатлист на слайд...
  (tab as any)._onOpenAfterTimeout = () => {
    renderStories();
    hotReloadGuard.appDialogsManager.xds[wasFilterId].clear();
  };

  (tab as any)._onClose = () => {
    delete hotReloadGuard.appDialogsManager.xds[filterId];
    tab.scrollable.onAdditionalScroll = undefined;
    hotReloadGuard.appDialogsManager.setFilterIdAndChangeTab(wasFilterId);
  };

  (tab as any)._onCloseAfterTimeout = () => {
    disposeStories?.();
    disposeStories = undefined;
    resizeStoriesContainer = undefined;
    autonomousDialogList.destroy();
    autonomousDialogList = undefined;
  };

  tab.container.id = 'chats-archived-container';
  tab.title.replaceChildren(i18n('ArchivedChats'));

  tab.header.classList.add('can-have-forum');
  tab.content.classList.add('can-have-forum');

  appendMenu();

  if(!hotReloadGuard.appDialogsManager.xds[filterId]) {
    const {ul, scrollable} = hotReloadGuard.appDialogsManager.l({
      title: undefined,
      id: filterId,
      localId: FOLDER_ID_ARCHIVE
    });
    scrollable.append(ul);
  }

  autonomousDialogList = hotReloadGuard.appDialogsManager.xds[filterId];

  const storiesListContainer = document.createElement('div');
  storiesListContainer.classList.add('stories-list');

  tab.header.after(storiesListContainer);

  const scrollable = autonomousDialogList.scrollable;
  tab.scrollable.container.replaceWith(scrollable.container);
  scrollable.attachBorderListeners(tab.container);
  // ! DO NOT UNCOMMENT NEXT LINE - chats will stop loading on scroll after closing the tab
  // tab.scrollable = scrollable;

  promiseCollector.collect(hotReloadGuard.appDialogsManager.setFilterIdAndChangeTab(filterId).then((/* {cached, renderPromise} */) => {
    // if(cached) {
    //   return renderPromise;
    // }
  }));

  return null;
};

export default ArchivedTab;
