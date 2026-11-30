const http = require('node:http');
const {listPosts} = require('./db.js');
const {renderHome} = require('./view.js');

const port = 3002;

const server = http.createServer((req, res) =>{

    if(req.url === '/data'){
        console.log('您已打开数据页面');

        const posts = listPosts(); 
        res.writeHead(200,{'Content-Type':'application/json; charset=utf-8'});
        res.end(JSON.stringify(posts));
        return;
    }

    const posts = listPosts();
    res.writeHead(200,{'Content-Type':"text/html; charset=utf-8"});
    res.end(renderHome(posts));
    
});

server.listen(port,() => {console.log(`服务器已经启动：http://127.0.0.1:${port}`)});