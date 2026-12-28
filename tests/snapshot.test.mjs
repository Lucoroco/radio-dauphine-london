import test from 'node:test';
import assert from 'node:assert/strict';
import {overview} from '../server/portal.mjs';

for (const president of [false,true]) test((president?'President':'Member')+' overview uses a single filtered database request',async()=>{
 const user={id:17,president,roles:[],permissions:[]};
 const calls=[];
 const expected={members:[],activity:[],requests:[],slots:[],waiting:[],equipment:[],loans:[],notifications:[],board:[],settings:{id:1},retries:2,pending:3};
 const result=await overview({one:async(sql,params)=>{calls.push({sql,params});return expected;}},user);
 assert.equal(calls.length,1);
 const [{sql,params}]=calls;
 assert.deepEqual(params,[17,president,president,president]);
 assert.match(sql,/r.owner=\$1 OR r.host=\$1 OR \$2/);
 assert.match(sql,/person=\$1 AND created_at<=now\(\)/);
 assert.match(sql,/SELECT starts,ends,status,CASE WHEN kind='Studio'/);
 assert.equal(sql.includes('FROM activity a'),president);
 assert.equal(sql.includes('FROM jobs WHERE'),president);
 assert.equal(sql.includes('email,position,roles,teams,shows,status,permissions,president FROM people'),president);
 assert.equal(!!result.resources.boardDrive,president);
 assert.equal(result.integrations.retries,president?2:undefined);
 assert.ok(!Object.hasOwn(result,'retries'));
 assert.deepEqual(result.requests,[]);
});
