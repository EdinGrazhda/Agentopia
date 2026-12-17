import type {Person,Update,Approval,Catalog} from './types'
export interface Job {id:string;text:string;stage:string;role:string;deps:string[];readOnly:boolean;owner?:string;review?:boolean;model?:string;effort?:string;turn?:string;end?:number}
export type Member=Person & {thread?:string;readOnly?:boolean;end?:number}
export type Entry=Update & {seq:number;time:number;job?:string;project:string;session?:string}
export type OfficeState={cwd:string;people:Member[];jobs:Job[];events:Entry[];seq:number;pending:(Approval & {id:string})[];limit:number;paused:boolean;templates:string[];budget:number}
export type Snapshot={cli?:boolean;state?:OfficeState;catalog?:Catalog;recent:string[];git:string;info:string;overview:{cwd:string;active:number;pending:number}[]}
export const running=(j:Job)=>['Assigned','In progress','Waiting'].includes(j.stage)
export const initial=(cwd:string):OfficeState=>({cwd,people:[{id:'main',name:'Codex',role:'Orchestrator',kind:'main',task:'',status:'available'}],jobs:[],events:[],seq:0,pending:[],limit:2,paused:false,templates:[],budget:0})
export function restore(s:OfficeState){
 s.pending=[]
 for(const j of s.jobs)if(running(j))j.stage='Blocked'
 for(const p of s.people)if(!['available','completed','error','interrupted'].includes(p.status))p.status='offline'
 if(s.jobs.some(j=>j.stage==='Ready'))s.paused=true
}
export function ready(s:OfficeState){
 const active=s.jobs.filter(running)
 if(s.paused||active.length>=s.limit||s.budget&&s.people.reduce((n,p)=>n+(p.tokens||0),0)>=s.budget)return
 return s.jobs.find(j=>j.stage==='Ready'&&j.deps.every(d=>s.jobs.some(k=>k.id===d&&k.stage==='Completed'))&&!active.some(k=>!!j.owner&&k.owner===j.owner||!j.readOnly&&!k.readOnly))
}
export const clean=(t:string)=>t.replace(/(bearer\s+|(?:api[_-]?key|password|token|secret|authorization|cookie)["']?\s*[:=]\s*["']?)[^\s"',]+/gi,'$1[redacted]').replace(/(?:sk-|gh[pousr]_|github_pat_)[\w-]{10,}/g,'[redacted]').replace(/-----BEGIN [^-]*PRIVATE KEY-----[\s\S]*?(?:-----END [^-]*PRIVATE KEY-----|$)/g,'[redacted]').slice(-24000)
export function apply(s:OfficeState,u:Update){
 let p=s.people.find(p=>p.id===u.id)
 if(!p&&u.child?.parent&&s.people.some(a=>a.id===u.child?.parent)){
 p={name:'Agent',role:'Subagent',status:'available',task:'',...u.child,id:u.id,thread:u.id,kind:'native',started:Date.now()}
 s.people.push(p)
 }
 if(!p)return
 if(u.child)Object.assign(p,u.child)
 const j=s.jobs.find(j=>j.owner===u.id&&running(j))
 if(u.turn&&j&&j.turn&&u.turn!==j.turn)return
 if(j&&u.turn&&u.type==='started')j.turn=u.turn
 if(u.model)p.model=u.model
 if(u.effort)p.effort=u.effort
 if(u.tokens!=null)p.tokens=u.tokens
 if(u.status)p.status=u.status
 if(u.type==='resolved')s.pending=s.pending.filter(a=>a.key!==(u.approval?.key||u.item))
 else if(u.approval&&!s.pending.some(a=>a.key===u.approval?.key))s.pending.push({...u.approval,id:u.id})
 if(['completed','interrupted','error'].includes(u.status||'')){
 p.end=Date.now()
 if(j){j.end=p.end;j.stage=u.status==='completed'?(j.review?'Review':'Completed'):u.status==='error'?'Failed':'Blocked'}
 s.pending=s.pending.filter(a=>a.id!==u.id)
 }
 if(s.pending.some(a=>a.id===u.id))p.status='waiting for approval'
 const text=clean(u.text||'')
 const prev=s.events.at(-1)
 if(prev&&prev.id===u.id&&prev.item===u.item&&prev.type==='delta'&&['delta','message'].includes(u.type)){
 prev.text=clean(u.type==='delta'?prev.text+text:text);prev.type=u.type;return
 }
 if(u.item&&u.type!=='delta'&&u.type!=='output'&&s.events.slice(-100).some(e=>e.id===u.id&&e.item===u.item&&e.type===u.type&&e.text===text&&e.status===u.status))return
 s.events.push({id:p.id,type:u.type,status:u.status,item:u.item,turn:u.turn,text,job:j?.id,session:p.thread,seq:++s.seq,time:Date.now(),project:s.cwd})
 if(s.events.length>600)s.events.shift()
}
