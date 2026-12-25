import assert from 'node:assert/strict';
import { beforeEach, test } from 'node:test';
import { api, saveProfile, setSession } from '../src/lib/nisarga.ts';

const storage = new Map();
globalThis.window = {};
globalThis.localStorage = {getItem: key => storage.get(key) ?? null, setItem: (key,value) => storage.set(key,value)};
const owner = {user:{id:'qa-owner'}, access_token:'fixture'};
const profile = {name:'નિસર્ગ',email:'test@example.test',phone:'12345678'};
beforeEach(() => {storage.clear();setSession(owner);});

test('accepts successful empty responses and preserves database errors', async () => {
  for(const status of [200,201,204]){
    globalThis.fetch = async () => new Response(null,{status});
    assert.equal(await api('connection_requests',{method:'POST'}),null);
  }
  globalThis.fetch = async () => Response.json({message:'Unable to save'}, {status:409});
  await assert.rejects(api('profiles'),/Unable to save/);
});

test('saves public and private fields and keeps the original published link after a rename', async () => {
  let slug, details;
  globalThis.fetch = async (url,options) => {
    if(!options.method) return Response.json(slug ? [{slug}] : []);
    const body=JSON.parse(options.body);
    if(url.includes('profile_contact_details?')) details=body;
    else slug=body.slug;
    return new Response(null,{status:201});
  };
  const initial=await saveProfile(owner,profile);
  assert.equal(details.email,profile.email);
  assert.equal(details.phone,profile.phone);
  assert.equal('share_email_with_connections' in details,false);
  assert.equal(await saveProfile(owner,{...profile,name:'Renamed business'}),initial);
});

test('surfaces a rejected private write so the owner can retry', async () => {
  globalThis.fetch = async (url,options) => !options.method ? Response.json([{slug:'existing'}])
    : url.includes('profile_contact_details?') ? Response.json({message:'Contact save failed'},{status:503})
    : new Response(null,{status:204});
  await assert.rejects(saveProfile(owner,profile),/Contact save failed/);
});