const http = require('node:http');
const {listPosts} = require('./db.js');

const server = http.createServer((req, res) =>{

    if(req.url === '/data'){
        console.log('您已打开数据页面');

        const posts = listPosts(); 
        res.writeHead(200,{'Content-Type':'application/json; charset=utf-8'});
        res.end(JSON.stringify(posts));
        return;
    }

    res.writeHead(200,{'Content-Type':"text/html; charset=utf-8"});

    console.log("有人访问！");
    res.end('<h1>你好啊，世界！</h1><h2>牛逼不牛逼</h2>');
});

server.listen(3001,() => {console.log('服务器已经启动：http://127.0.0.1:3001')});