import { createApi } from './server.mjs';
const api=createApi({dbPath:process.env.RECAP_DB_PATH ?? 'data/recap.db'});
api.listen(Number(process.env.PORT ?? 3000),process.env.HOST ?? '127.0.0.1',()=>{
  console.log('年报 API 已监听 '+api.address().address+':'+api.address().port);
});
