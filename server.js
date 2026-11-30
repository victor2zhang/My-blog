const http = require('node:http');
const {listPosts, createPost, getPostById} = require('./db.js');
const {renderHome, renderNewForm, renderPost} = require('./view.js');

const port = 3002;

const server = http.createServer((req, res) =>{

    if(req.method ==='GET' && req.url ==='/new'){
        res.writeHead(200,{'Content-Type':'text/html;charset=utf-8'});
        res.end(renderNewForm());
        return;
    }

    if(req.method === 'POST' && req.url ==='/new'){
        let raw = '';
        req.on('data',(chunk)=>{
            raw = raw + chunk;
        });

        req.on('end',()=>{
            const params = new URLSearchParams(raw);
            const title = params.get('title');
            const body = params.get('body');

            createPost(title,body);

            res.writeHead(303,{Location: '/'});
            res.end();
        })
        return;
    
    
    };

    if(req.url?.startsWith('/p/')){
        const id = Number(req.url.split('/')[2]);
        const post = getPostById(id);

        if(!post){
            res.writeHead(404,{'Content-Type':'text/html; charset=utf-8'});
            res.end(`<h1>404</h1><p>这篇文章不存在。</p><p><a href="/">回首页</a></p>`);
            return;
        }

        res.writeHead(200,{'Content-Type':'text/html;charset=utf-8'});
        res.end(renderPost(post));
        return;
    }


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