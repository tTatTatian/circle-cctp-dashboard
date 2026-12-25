import {useId} from 'react';
export function ChoiceGroup<T extends string>({legend,value,choices,disabled,onChange}:{legend:string;value:T;choices:readonly {value:T;label:string;description?:string}[];disabled?:boolean;onChange:(value:T)=>void}){
 const name=useId();
 return <fieldset className="choice-group" disabled={disabled}><legend>{legend}</legend><div className="choice-grid">{choices.map(choice=><label className="choice-option" key={choice.value}><input type="radio" name={name} value={choice.value} checked={value===choice.value} onChange={()=>onChange(choice.value)}/><span className="choice-content"><strong>{choice.label}</strong>{choice.description&&<small>{choice.description}</small>}</span></label>)}</div></fieldset>;
}
