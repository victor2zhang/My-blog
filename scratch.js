// ============================================
// JS 最小语法演示
// 运行方式：node scratch.js
// 对照着输出看，每一段都单独理解
// ============================================

// ① 变量：const 不能重新赋值，let 可以
const name = '小黑';
let count = 1;
count = count + 1;          // let 可以改
console.log('① 变量:', name, count);

// ② 对象：一堆"键: 值"，像 C# 的匿名对象
const post = { id: 1, title: '第一篇', body: '正文' };
console.log('② 对象:', post.title);          // 用点取
console.log('② 对象:', post['title']);       // 用方括号取（同名）

// ③ 数组：和 C# 的 List 差不多
const list = [post, { id: 2, title: '第二篇', body: '正文2' }];
console.log('③ 数组长度:', list.length);
console.log('③ 数组第一个:', list[0].title);
console.log('③ 整个数组:', list);            // node 会打印成 [ { ... }, { ... } ]

// ④ 函数：两种写法，完全等价
function add(a, b) {
  return a + b;
}
const addArrow = (a, b) => a + b;   // 箭头函数：省掉 function 和 return

console.log('④ 函数:', add(1, 2), addArrow(1, 2));

// ⑤ 模板字符串：反引号里可以用 ${} 塞变量
const word = '世界';
console.log(`⑤ 模板字符串: 你好，${word}`);

// ⑥ 解构：从对象里按名字把属性"拆"出来
const { id, title } = post;          // 等价于 const id = post.id; const title = post.title;
console.log('⑥ 解构:', id, title);

// ⑦ 模块导出 + 解构接收（db.js 里就是这个模式）
const myModule = { listPosts: () => ['文章A', '文章B'] };
const { listPosts } = myModule;      // 等价于 const listPosts = myModule.listPosts;
console.log('⑦ 从模块取函数:', listPosts());

// ⑧ 回调：把一个函数交给别人，等它需要的时候再调用
//    server.js 里的 http.createServer((req, res) => {...}) 就是这种
setTimeout(() => console.log('⑧ 回调: 这行 1 秒后才打印'), 1000);

console.log('⑧ 回调: 这行会先打印，因为上面只是"登记"了一个函数');
