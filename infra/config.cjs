const fs=require('node:fs')
fs.writeFileSync('.env',fs.readFileSync('.env.example','utf8').replace(/=$/gm,()=> '='+crypto.randomUUID()),{flag:'wx'})
