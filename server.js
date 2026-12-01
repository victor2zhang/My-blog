const http = require('node:http');
const {listPosts, createPost, getPostById,findUserByUserName,getUserById, updatePost,deletePost} = require('./db.js');
const {renderHome, renderNewForm, renderPost,renderLogin,renderEditForm} = require('./view.js');
const {hashPassword,verifyPassword,createSession,getSessionUserId,destroySession} = require('./auth.js');

const port = 3002;

function getCookie(req,name){
    const raw = req.headers.cookie || '';
    for (const part of raw.split(';')){
        const [k,v] = part.trim().split('=');
        if(k===name) return v;
    }
    return null;
}

const server = http.createServer((req, res) =>{

    const token = getCookie(req,'sid');
    const userId = getSessionUserId(token);
    const user = userId ? getUserById(userId) : null;

    if(req.method === 'GET' && req.url ==='/login'){
        res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
        res.end(renderLogin(''));
        return;
    }

    if(req.method === 'POST' && req.url ==='/login'){
        let raw = '';
        req.on('data', (chunk) => { raw = raw + chunk; });
        req.on('end',()=>{
            const params = new URLSearchParams(raw);
            const username = params.get('username');
            const password = params.get('password');
            const user = findUserByUserName(username);

            if (!user || !verifyPassword(password, user.password_hash)) {
            res.writeHead(401, { 'Content-Type': 'text/html; charset=utf-8' });
            res.end(renderLogin('用户名或密码不正确'));
             return;
         }
            const newToken = createSession(user.id);
            res.writeHead(303,{
                  Location:'/',
                  'Set-Cookie':`sid=${newToken};Path=/;Httponly`,
               });
                res.end();
            });
            return;

    }

    if(req.method === 'POST' && req.url ==='/logout'){
        destroySession(token);
        res.writeHead(303,{
            Location:'/',
            'Set-Cookie':'sid=;Path=/;Max-Age=0',
        });
        res.end();
        return;
    }

    const needLogin = 
        req.url === '/new' ||
        req.url.startsWith('/edit/')||
        req.url.startsWith('/delete/')
        ;

    if(needLogin && !userId){
        res.writeHead(303, { Location: '/login' });
        res.end();
        return;
    }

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

    if(req.method === 'GET' && req.url.startsWith('/edit/')){
        const id = Number(req.url.split('/')[2]);
        const post = getPostById(id);

        if(!post){
            res.writeHead(404,{'Content-Type':'text/html;charset=utf-8'});
            res.end('<h1>404</h1><p>文章不存在。</p>');
            return;
        }
        res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
        res.end(renderEditForm(post));
        return;
    }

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

    //编辑
    if(req.method === 'POST' && req.url.startsWith('/edit/')){
        const id = Number(req.url.split('/')[2]);
        let raw = '';
        req.on('data',(chunk)=>{
            raw = raw +chunk;
        })

        req.on('end',()=>{
            const params = new URLSearchParams(raw);
            updatePost(id,params.get('title'),params.get('body'));
            res.writeHead(303, { Location: `/p/${id}` });
            res.end();
        })
        return;
    }

    if(req.method === 'POST' && req.url.startsWith('/delete/')){
        const id = Number(req.url.split('/')[2]);
        deletePost(id);
        res.writeHead(303, { Location: '/' });
        res.end();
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
    res.end(renderHome(posts,user));
    
});

server.listen(port,() => {console.log(`服务器已经启动：http://127.0.0.1:${port}`)});