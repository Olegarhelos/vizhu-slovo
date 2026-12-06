// Переключение экранов. Каждый экран — функция, которая возвращает элемент страницы.
const screens = {};
const ups = {}; // куда ведёт кнопка «Назад» с каждого экрана
let leaveHandlers = [];
let current = null;
let armed = false; // есть ли в истории браузера запись, которую «съест» кнопка «Назад»

// up(params) возвращает [имя экрана, параметры] — куда вернуться. Без up «Назад» закрывает приложение.
export function screen(name, render, up = null) {
  screens[name] = render;
  ups[name] = up;
}

// Экран может попросить: «когда с меня уйдут — выключи камеру / останови показ».
export function onLeave(fn) {
  leaveHandlers.push(fn);
}

export function go(name, params = {}) {
  for (const fn of leaveHandlers) {
    try {
      fn();
    } catch (e) {
      console.warn(e);
    }
  }
  leaveHandlers = [];
  current = { name, params };
  if (!armed) {
    history.pushState(null, '');
    armed = true;
  }
  const root = document.getElementById('app');
  root.replaceChildren(screens[name](params));
  window.scrollTo(0, 0);
}

// Кнопка «Назад» на Android и в браузере: возвращаемся на экран выше, а не выходим из приложения.
window.addEventListener('popstate', () => {
  armed = false;
  const up = current && ups[current.name] && ups[current.name](current.params);
  if (up) go(up[0], up[1] || {});
});
