window.__ModuleLoader__.load({
  id: 'dsh-blts-desk',
  factory(require) {
    const React = require('react');
    const h = React.createElement;
    const key = 'dsh-blts-desk';
    const address = 'http://127.0.0.1:18462/';
    function hostTheme() {
      const value = getComputedStyle(document.documentElement).getPropertyValue('--dsw-alias-bg-base').trim();
      const target = document.createElement('span');
      target.style.color = value;
      if (value && target.style.color) {
        document.documentElement.append(target);
        const rgb = getComputedStyle(target).color.match(/^rgba?\((\d+)[, ]/);
        target.remove();
        if (rgb) return Number(rgb[1]) < 128 ? 'dark' : 'light';
      }
      return matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
    }
    function Desk() {
      const [theme, setTheme] = React.useState(hostTheme);
      const frame = React.useRef(null);
      const [attempt, retry] = React.useReducer(number => number + 1, 0);
      const [ready, setReady] = React.useState(false);
      React.useEffect(() => {
        function onReady(event) {
          if (event.origin === new URL(address).origin && event.source === frame.current?.contentWindow &&
              event.data === 'blts-board-ready') setReady(true);
        }
        window.addEventListener('message', onReady);
        return () => window.removeEventListener('message', onReady);
      }, []);
      React.useEffect(() => {
        if (ready) return;
        const timeout = setTimeout(retry, Math.min(1500 * (attempt + 1), 8000));
        return () => clearTimeout(timeout);
      }, [ready, attempt]);
      React.useEffect(() => {
        const update = () => setTheme(hostTheme());
        const observer = new MutationObserver(update);
        [document.documentElement, document.body].forEach(node => observer.observe(node, { attributes: true }));
        const media = matchMedia('(prefers-color-scheme: dark)');
        media.addEventListener('change', update);
        return () => { observer.disconnect(); media.removeEventListener('change', update); };
      }, []);
      return h('iframe', { key:attempt, ref:frame, title: 'BLTS 素材工作台', src: address + '?theme=' + theme,
        style: { display:'block', flex:'1 1 auto', width:'100%', height:'100%', minHeight:0, border:0 } });
    }
    const mark = () => h('b', { style: { fontFamily:'Georgia,serif', fontSize:19 } }, 'B');
    return { inject:['slots'], apply(ctx) {
      ctx.effect(() => ctx.slots.inject('main', () => ctx.slots.register({ name:'main', key }, Desk)));
      ctx.effect(() => ctx.slots.inject('sidebar.panellist', () => ctx.slots.register(
        { name:'sidebar.panellist', id:key, order:42, label:() => 'BLTS 编辑部' }, mark)));
    } };
  }
});
