import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import vm from 'node:vm';

test('client.js registers expected DSH UI slots, right sidebar drawer, session panel card, and locale dictionaries', async () => {
  const source = await readFile(new URL('../client.js', import.meta.url), 'utf8');
  let registeredModule = null;

  const sandbox = {
    window: {
      __ModuleLoader__: {
        load(mod) {
          registeredModule = mod;
        },
      },
    },
  };
  vm.runInNewContext(source, sandbox);

  assert.equal(registeredModule?.id, 'dsh-opencode-lead');
  const fakeReact = {
    createElement: (type, props, ...children) => ({ type, props, children }),
    useState: (init) => [typeof init === 'function' ? init() : init, () => {}],
    useEffect: () => {},
    useCallback: (fn) => fn,
  };
  const plugin = registeredModule.factory((id) => {
    if (id === 'react') return fakeReact;
    throw new Error(`Unexpected require: ${id}`);
  });

  const registeredSlots = [];
  const slotRenders = new Map();
  const registeredLocales = [];
  const registeredRightTabs = [];
  const registeredShortcuts = [];
  const openedTabs = [];

  const slots = {
    inject(_name, cb) {
      return cb();
    },
    register(meta, render) {
      registeredSlots.push(meta.name);
      slotRenders.set(meta.name, render);
      return () => {};
    },
  };
  const sidebarRight = {
    openTab(id) { openedTabs.push(id); },
    commandTarget(target) { return target; },
    openTabFromTarget(id) { openedTabs.push(id); },
  };
  const ctx = {
    effect(cb) {
      const dispose = cb();
      assert.equal(typeof dispose, 'function');
    },
    get(service) {
      if (service === 'sidebarRight') return sidebarRight;
      return undefined;
    },
    inject(deps, cb) {
      const scoped = { slots };
      if (deps.includes('sidebarRightTabs')) {
        scoped.sidebarRightTabs = {
          register(tab) {
            registeredRightTabs.push(tab);
            return () => {};
          },
        };
      }
      if (deps.includes('shortcuts')) {
        scoped.shortcuts = {
          register(def) {
            registeredShortcuts.push(def);
            return () => {};
          },
        };
      }
      if (deps.includes('sidebarRight')) scoped.sidebarRight = sidebarRight;
      const dispose = cb(scoped);
      return { dispose: typeof dispose === 'function' ? dispose : () => {} };
    },
    locale: {
      bind: (ns) => (key) => `${ns}:${key}`,
      register: (ns, dicts) => {
        registeredLocales.push({ ns, langs: Object.keys(dicts) });
        return () => {};
      },
    },
    slots,
  };

  plugin.apply(ctx);
  assert.deepEqual(registeredLocales, [{ ns: 'dshOpencodeLead', langs: ['zh', 'en'] }]);
  assert.deepEqual(registeredSlots, [
    'settings.section',
    'plugins.row.config',
    'conversation.session.header.actions',
    'conversation.session.panel.section',
    'sidebar.right.pane.tab',
    'sidebar.right.pane.tab.title',
    'main',
    'sidebar.panellist',
  ]);
  assert.equal(registeredRightTabs.length, 1);
  assert.equal(registeredRightTabs[0].id, 'opencode-lead');
  assert.equal(registeredShortcuts.length, 1);
  assert.equal(registeredShortcuts[0].id, 'dsh-opencode-lead.open');

  const resolvedShortcut = registeredShortcuts[0].resolve({ target: { pane: 1 } });
  assert.equal(resolvedShortcut.status, 'handled');
  resolvedShortcut.run();
  assert.deepEqual(openedTabs, ['opencode-lead']);

  assert.match(source, /new EventSource\(/);
  assert.match(source, /statusLabel/);
  assert.match(source, /h\('details'/);
  assert.match(source, /TaskComposer/);
  assert.match(source, /ReviewSection/);
  assert.match(source, /SessionPanelCard/);
  assert.match(source, /DrawerBoard/);
  assert.match(source, /OverviewBoard/);
  assert.match(source, /TaskInspector/);
  assert.match(source, /--dsw-alias-bg-layer-1/);
  assert.match(source, /dsh-oc-hdr-pill/);
  assert.match(source, /MiniSwitch/);
  assert.match(source, /role:\s*'switch'/);
  assert.match(source, /dsh-oc-kpi-bar/);
  assert.match(source, /dsh-oc-swarm/);
  assert.match(source, /scope=all/);
  assert.match(source, /autoStartIfEnabled/);
  assert.match(source, /getWebAuth/);
  assert.doesNotMatch(source, /\/Users\/|C:\\Users\\/);
  assert.doesNotMatch(source, /preflight\.git'/);

  assert.ok(slotRenders.get('main')());
  assert.ok(slotRenders.get('settings.section')());
  assert.ok(slotRenders.get('conversation.session.header.actions')({ sessionId: 'sess-1' }));
  assert.ok(slotRenders.get('conversation.session.panel.section')({ sessionId: 'sess-1' }));
  assert.ok(slotRenders.get('sidebar.right.pane.tab')({ sessionId: 'sess-1' }));
  assert.ok(slotRenders.get('sidebar.right.pane.tab.title')());
});
