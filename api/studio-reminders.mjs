import {QueueClient} from '@vercel/queue';
import {deliver} from '../server/delivery.mjs';
import {scheduleWakeups} from '../server/studio-reminders.mjs';
const queue=new QueueClient();
export default queue.handleNodeCallback(async ({request,id})=>{
 await deliver(request);
 await scheduleWakeups(request,id);
},{retry:()=>({afterSeconds:60})});
