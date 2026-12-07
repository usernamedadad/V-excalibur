import {expect,it} from 'vitest';
import {enforceExperienceInput,withExperienceModelPolicy,assertExperienceOriginalInput} from './modelPolicy';

it('admits tool and repair continuations independently of the initial input guard',()=>{
  withExperienceModelPolicy(()=>{
    const messages:Record<string,unknown>[]=[{role:'user',content:'draw a deployment'}];
    expect(enforceExperienceInput(messages)).toBe(true);
    expect(()=>assertExperienceOriginalInput({prompt:'原'.repeat(50000)})).toThrow('当前请求和画布');
    messages.push({role:'assistant',reasoning_content:'思'.repeat(50000),tool_calls:[{id:'lookup'}]},
      {role:'tool',tool_call_id:'lookup',content:'materials'},
      {role:'assistant',content:'x'.repeat(180000)}, {role:'user',content:'repair the draft'});
    const before=JSON.stringify(messages);
    expect(Buffer.byteLength(before)).toBeGreaterThan(131072);
    expect(enforceExperienceInput(messages)).toBe(true);
    expect(JSON.stringify(messages)).toBe(before);
    expect(()=>enforceExperienceInput('x'.repeat(1048576))).toThrow('生成的上下文');
  });
});

it('keeps monetary-account continuation bounds within its reserved input allowance',()=>{
  withExperienceModelPolicy(()=>{
    enforceExperienceInput('small');
    expect(()=>enforceExperienceInput('x'.repeat(140000))).toThrow('生成的上下文');
  },undefined,false,undefined,undefined,{continuationLimit:131072});
});

it('retains initial admission limits per request without limiting custom APIs',()=>{
  withExperienceModelPolicy(()=>enforceExperienceInput('small'));
  expect(()=>withExperienceModelPolicy(()=>enforceExperienceInput('x'.repeat(131073))))
    .toThrow('当前请求和画布');
  expect(enforceExperienceInput('x'.repeat(2000000))).toBe(false);
});

it('excludes server-prepared images from the text allowance only for image tasks',()=>{
  const messages=[{role:'user',content:[{image_url:{url:'data:image/png;base64,'+'A'.repeat(200000)}}]}];
  expect(withExperienceModelPolicy(()=>enforceExperienceInput(messages),undefined,true)).toBe(true);
  expect(()=>withExperienceModelPolicy(()=>enforceExperienceInput(messages))).toThrow('当前请求和画布');
});
