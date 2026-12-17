import {expect,it} from 'vitest';
import fixture from './fixtures/version-matrix/v26.json';
import {validateCapabilityReport} from './validate';
import {industryIssues,industryRows} from './industry-view';
import {presentationSources} from './presentation/sources';
import {initialCapabilityRevision} from './revision';
import {blank,original,publish} from './presentation/model';

it('keeps organic peers off the local panel; maps alone cannot trigger a Local Pack gap',()=>{
 const check=validateCapabilityReport(fixture.report);
 if(!check.ok)throw Error('Invalid v26 fixture');
 const report=structuredClone(check.report), n=report.customer_narrative!;
 const row=n.search_rows[0];
 n.search_rows=[row];row.query='HVAC repair Austin';row.maps.position=4;
 row.organic.status='not_detected';row.organic.position=null;row.page_one_peers=['Example HVAC (#2)'];
 row.local_pack.status='not_checked';row.local_pack.position=null;
 n.industry!.local_leads=[];
 const issues=industryIssues(report,[]);
 expect(issues.find(i=>i.family==='organic_gap')?.issue.problem).toContain('Example HVAC (#2)');
 expect(issues.some(i=>i.family==='local_edge')).toBe(false);
 expect(JSON.stringify(industryRows(report))).not.toContain('Example HVAC');
 row.local_pack.status='observed';row.local_pack.position=4;
 expect(industryIssues(report,[]).some(i=>i.family==='local_edge')).toBe(true);
});
it('leaves service labels out of the white-label frozen document',()=>{
 const result=validateCapabilityReport(fixture.report);if(!result.ok)throw Error('Invalid fixture');
 const r=result.report, s=presentationSources(r,initialCapabilityRevision(r));
 const published=publish(s,{brand:blank,edits:s.map(original)});
 expect(published.blocks.every(b=>!('service' in b))).toBe(true);
 expect(r.schema_version).toBe('2.2.20');
});
