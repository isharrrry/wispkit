# 二级菜单指针探针

真浏览器验证右键菜单的二级菜单：指针从带子项的条目滑进子菜单时子菜单必须活着，离开后必须关闭。

jsdom 测不到这条 —— 它没有布局，`pointerenter` / `pointerleave` 的命中判定与真实浏览器不同，
而用户报的缺陷正是「鼠标一进入子菜单就消失」（`pointerleave` 立刻删 DOM，指针落下时人已经没了）。

```
node tools/hover-probe/probe.mjs
```

脚本会：

1. 起一个只读静态服务器（端口 8123），把仓库根暴露给 `probe.html`；
2. 用 `--headless=new` 启动本机 Edge（路径见 `EDGE` 常量），经 CDP 发**真实**的
   `Input.dispatchMouseEvent`，而不是合成 DOM 事件；
3. 按真实轨迹插值移动指针（不是瞬移），逐条断言，最后截图到 `hover-submenu.png`。

只依赖 Node 内置模块与全局 `WebSocket`（Node 22+），不新增 npm 依赖，不进 `npm test`。
