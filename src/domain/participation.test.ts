import {it,expect} from 'vitest'
import Decimal from 'decimal.js'
import {participation,coverage} from './participation'
import {presetDateRange} from './operatingCalendar'

it('A · el residual conserva los importes y ocupa un único lugar',()=>{
 const values=new Map([60,20,10,6,4].map((n,i)=>[String(i),new Decimal(n)]))
 expect(participation(values,10,10).slices.map(r=>r.value)).toEqual([60,20,10,10])
 expect(participation(values,3,10).slices.map(r=>r.value)).toEqual([60,20,20])
 expect(participation(values,1,0).slices).toEqual([{name:'Otros',value:100}])
 expect(participation(new Map(),10,10).slices).toEqual([])
 const cents=new Map(Array.from({length:11},(_,i)=>[String(i),new Decimal('0.01')]))
 expect(participation(cents,10,0).slices.at(-1)).toEqual({name:'Otros',value:0.02})
 expect(participation(cents,11,0).slices).toHaveLength(11)
 cents.delete('10')
 expect(participation(cents,10,10).slices.at(-1)?.value).toBe(0.01)
})
it('B · cobertura homogénea, mínimo ausente y semana desde el lunes',()=>{
 expect([0,5,6].map(n=>coverage(n,5))).toEqual([0,100,120])
 expect(coverage(0,0)).toBeNull()
 expect(presetDateRange('today','2026-12-20')).toEqual({from:'2026-12-20',to:'2026-12-20'})
 expect(presetDateRange('week','2026-12-20').from).toBe('2026-12-14')
})
