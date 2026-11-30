const http = require('node:http');

const server = http.createServer((req, res) =>{
    res.writeHead(200,{'Content-Type':"text/html; charset=utf-8"});

    res.end('<h1>nihao,helloworld server!</h1>');
});

server.listen(3000,() => {console.log('服务器已经启动：http://127.0.0.1:3000')});