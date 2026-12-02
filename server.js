const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const {listPosts, createPost, getPostById,findUserByUserName,getUserById, updatePost,deletePost} = require('./db.js');
const {renderHome, renderNewForm, renderPost,renderLogin,renderEditForm} = require('./view.js');
const {hashPassword,verifyPassword,createSession,getSessionUserId,destroySession} = require('./auth.js');

const port = 3002;

const PUBLIC_DIR = path.join(__dirname,'public');

const MIME={
    '.html':'text/html;charset=utf-8',
    '.css': 'text/css; charset=utf-8',
    '.js': 'text/javascript; charset=utf-8',
    '.svg': 'image/svg+xml',
    '.png': 'image/png',
    '.ico': 'image/x-icon',
}

function getCookie(req,name){
    const raw = req.headers.cookie || '';
    for (const part of raw.split(';')){
        const [k,v] = part.trim().split('=');
        if(k===name) return v;
    }
    return null;
}


//序列化json并发送给浏览器的函数
function json(res,status,data){
    const body = JSON.stringify(data);
    res.writeHead(status,{
        'Content-Type':'application/json;charset=utf-8',
        'Content-Length':Buffer.byteLength(body),

    });
    res.end(body);
    return;
}

function serverStatic(res,urlPath){
    const rel = urlPath === '/' ? 'index.html' :urlPath.replace(/^\/+/, '');
    //const rel = urlPath.replace(/^\/+/, '');

    const filePath = path.normalize(path.join(PUBLIC_DIR,rel));

    if (!filePath.startsWith(PUBLIC_DIR)) return false;


    //如果文件不存在，或者是目录，那么给后面
    if(!fs.existsSync(filePath)) return false;
    if(!fs.statSync(filePath).isFile()) return false;

    const ext = path.extname(filePath).toLowerCase();
    res.writeHead(200,{'Content-Type':MIME[ext] || 'application/octet-stream'});


    //流式发送文件内容
    fs.createReadStream(filePath).pipe(res);

    //告诉已经处理完毕了
    return true;

}

const server = http.createServer((req, res) =>{

    //有文件，就直接发，不用走路由
    const pathname = req.url.split('?')[0];
    if (serverStatic(res,pathname)) return;

    const token = getCookie(req,'sid');
    const userId = getSessionUserId(token);
    const user = userId ? getUserById(userId) : null;

    if(req.method === 'GET' && pathname ==='/api/me'){
        return json(res,200,{user});
    }

    if(req.method === 'POST' && pathname ==='/api/login'){
        let raw = '';
        req.on('data',(chunk)=>{raw = raw+chunk});
        req.on('end',()=>{
            const form = new URLSearchParams(raw);
            const found = findUserByUserName(form.get('username'));

            if(!found || !verifyPassword(form.get('password'),found.password_hash)){
                json(res,401,{error:'用户名或密码不正确！'});
                return;
            }

            const newToken = createSession(found.id);
            res.setHeader('Set-Cookie',`sid=${newToken};Path=/;HttpOnly;SameSite=Lax`);
            json(res,200,{user:{id: found.id, username: found.username}});
        });
        return;
    }

    if(req.method === 'POST' && pathname === '/api/logout'){
        destroySession(token);
        res.setHeader('Set-Cookie','sid=;Path=/;Max-Age=0');
        return json(res,200,{ok:true});
    }
    
    
    if(req.method === 'GET' && pathname ==='/login'){
        return serverStatic(res, '/login.html');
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

    if(req.method ==='GET' && pathname ==='/new'){
        return serverStatic(res, '/new.html');
    }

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

    if(req.method === 'GET' && pathname.startsWith('/p/')){
        return serverStatic(res,'/post.html');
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

    if(req.method === 'GET' && pathname === '/api/posts'){
        return json(res,200,listPosts());
    }

    // 新建文章（需登录）
    if(req.method === 'POST' && pathname === '/api/posts'){
        if(!user) return json(res, 401, { error: '请先登录' });

        let raw = '';
        req.on('data',(chunk)=>{ raw = raw + chunk; });

        req.on('end',()=>{
            const form = new URLSearchParams(raw);
            const title = (form.get('title') || '').trim();
            const content = (form.get('body') || '').trim();

            if(!title || !content){
                json(res, 400, { error: '标题和正文都不能为空' });
                return;
            }

            const id = createPost(title, content);
            json(res, 201, { id });
        });
        return;
    }

    if(req.method === 'GET' && pathname.startsWith('/api/posts/')){
        const id = Number(pathname.split('/')[3]);
        const post = getPostById(id);
        if(!post) return json(res,404,{error:'文章不存在！'});
        return json(res,200,post);
    }


    res.writeHead(404,{'Content-Type': 'text/plain; charset=utf-8'});
    res.end('404 not found');
    return;
    
});

server.listen(port,() => {console.log(`服务器已经启动：http://127.0.0.1:${port}`)});