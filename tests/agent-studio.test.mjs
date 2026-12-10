import test from 'node:test';
import assert from 'node:assert/strict';
import { normalizeAgentStudio, studioPrompt } from '../src/agent-studio.mjs';

test('Agent Studio keeps model selection, language policy and approved knowledge separate from secrets', () => {
  const config=normalizeAgentStudio({
    model:{protocol:'openai-compatible',baseUrl:'https://models.example/v1/',name:'model-a'},
    personality:{languages:'رد بلغة آخر رسالة حتى لو تغيّرت فجأة.'},
    knowledge:{approved:['RePay مساعد مالي'],restricted:['لا تذكر المفاتيح']},
    search:{defaultCountry:'SA',allowedCountries:['SA']},
    skills:{search:true},
  });
  assert.equal(config.model.baseUrl,'https://models.example/v1');
  assert.match(studioPrompt(config),/آخر رسالة/);
  assert.match(studioPrompt(config),/RePay مساعد مالي/);
  assert.equal('apiKey' in config.model,false);
});
