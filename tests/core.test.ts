import {it,expect} from 'vitest'
import {ready,clean,apply,initial,restore} from '../src/core'
it('serializes writers and gates on review',()=>{
 const s=initial('/one')
 const task={id:'a',text:'a',stage:'Review',role:'',deps:[],readOnly:false}
 s.jobs.push(task,{...task,id:'b',deps:['a'],stage:'Ready'})
 expect(ready(s)).toBeUndefined()
 task.stage='Completed'
 expect(ready(s)?.id).toBe('b')
 s.jobs.push({...task,id:'c',stage:'Assigned'})
 expect(ready(s)).toBeUndefined()
 s.jobs[1].readOnly=true
 expect(ready(s)?.id).toBe('b')
 s.paused=true
 expect(ready(s)).toBeUndefined()
})
it('isolates unknown events, reconciles deltas, terminal events and restart',()=>{
 const s=initial('/one')
 apply(s,{id:'unknown',type:'delta',text:'secret'})
 expect(s.events).toHaveLength(0)
 s.jobs.push({id:'a',owner:'main',text:'do',stage:'In progress',role:'',deps:[],readOnly:false})
 for(const text of ['a','b'])apply(s,{id:'main',type:'delta',text,item:'1'})
 expect(s.events.at(-1)?.text).toBe('ab')
 apply(s,{id:'main',type:'message',text:'ab',item:'1'})
 expect(s.events).toHaveLength(1)
 apply(s,{id:'main',type:'done',status:'completed'})
 expect(s.jobs[0].stage).toBe('Completed')
 s.jobs[0].stage='In progress'
 restore(s)
 expect(s.jobs[0].stage).toBe('Blocked')
})
it('masks common secrets',()=>expect(clean('Bearer abcdefghijklmnop API_KEY=bad sk-abcdefghijklmno')).not.toMatch(/abc|bad/))
it('does not bind a resumed job to earlier usage or replayed terminal notifications',()=>{
 const s=initial('/one')
 s.jobs.push({id:'a',owner:'main',text:'next',stage:'In progress',role:'',deps:[],readOnly:false})
 apply(s,{id:'main',type:'usage',turn:'old',tokens:12})
 apply(s,{id:'main',type:'started',turn:'new',status:'thinking'})
 apply(s,{id:'main',type:'interrupted',turn:'old',status:'interrupted'})
 expect(s.jobs[0].turn).toBe('new')
 expect(s.jobs[0].stage).toBe('In progress')
 apply(s,{id:'main',type:'completed',turn:'new',status:'completed'})
 expect(s.jobs[0].stage).toBe('Completed')
})
