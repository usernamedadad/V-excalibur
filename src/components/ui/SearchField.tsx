"use client";

import {Search, X} from 'lucide-react';

type SearchFieldProps = {
  value: string;
  onValueChange: (value: string) => void;
  label: string;
  placeholder?: string;
  className?: string;
};

export default function SearchField({value,onValueChange,label,placeholder=label,className=''}:SearchFieldProps) {
  return <div className={`studio-search-field ${className}`}>
    <Search size={17} aria-hidden="true"/>
    <input type="search" value={value} onChange={event=>onValueChange(event.target.value)} aria-label={label} placeholder={placeholder}/>
    {value&&<button type="button" aria-label={`清空${label}`} onClick={event=>{event.preventDefault();onValueChange('');event.currentTarget.parentElement?.querySelector('input')?.focus();}}><X size={15} aria-hidden="true"/></button>}
  </div>;
}
