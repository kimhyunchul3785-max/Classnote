// Regenerate only the example student's projection; peer identities and submissions never enter the APK.
import {writeFileSync} from 'node:fs';
import {createDemoState,DEMO_STUDENT_ID} from '../../lib/demo.mjs';
import {projectState} from '../../lib/domain.mjs';
const reference='2026-12-15';
const state=projectState(createDemoState(new Date(reference+'T12:00:00+09:00')),{role:'student',studentId:DEMO_STUDENT_ID});
writeFileSync(new URL('../app/src/main/assets/native_demo.json',import.meta.url),JSON.stringify({reference,state})+'\n');
