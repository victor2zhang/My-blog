const crypto = require('node:crypto');

//密码加盐算成哈希值
function hashPassword(password){
    const salt = crypto.randomBytes(16).toString('hex');
    const hash = crypto.scryptSync(password,salt,64).toString('hex');
    return salt+':'+hash;
}

//验证密码
function verifyPassword(inputpwd,stored){
    const[salt,hash] = stored.split(':');
    const check = crypto.scryptSync(inputpwd,salt,64).toString('hex');
    return check === hash;
}

//会话表
const sessions = new Map();

function createSession(userId){
    const token = crypto.randomBytes(24).toString('hex');
    sessions.set(token,userId);
    return token;
}

function getSessionUserId(token){
    if(!token) return null;
    return sessions.get(token) || null;
}

function destroySession(token){
    sessions.delete(token);
}

module.exports={hashPassword,verifyPassword,createSession,getSessionUserId,destroySession};
