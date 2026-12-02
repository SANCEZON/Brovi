import {escape as e} from './catalog.mjs'

export function filterGroup(label,name,entries,current,multiple=false){
 const options=entries.map(([value,title])=>`<label class="filter-pill"><input type="${multiple?'checkbox':'radio'}" name="${e(name)}" value="${e(value)}"${!multiple&&value===current?' checked':''}><span>${e(title)}</span></label>`).join('')
 return `<fieldset class="filter-group"><legend>${e(label)}</legend><div class="filter-options">${options}</div></fieldset>`
}
