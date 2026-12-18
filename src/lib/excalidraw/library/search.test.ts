import { expect, it } from 'vitest';
import { searchQuery, searchScore, searchTerms } from './search';
import { libraryDesignCatalog } from './catalog';

it('matches independent terms across bilingual aliases, without relaxing product boundaries', () => {
  const fields = searchTerms('Kubernetes Ingress', ['K8s Ingress','Kubernetes 入口']);
  expect(searchScore(searchQuery('入口 K8s'), fields)).toBeGreaterThan(0);
  expect(searchScore(searchQuery('ＡＷＳ 入口'), fields)).toBe(0);
  expect(searchScore(searchQuery('Go'), searchTerms('Google Logo'))).toBe(0);
});

it('puts exact names and aliases above cloud variants in the shipped catalogue', () => {
  const items = libraryDesignCatalog();
  for (const [term, product] of [['Redis','Redis'],['PG数据库','PostgreSQL'],['入口 K8s','Kubernetes Ingress']]) {
    const query = searchQuery(term);
    const ranked = items.map(item => ({ item, score: searchScore(query,searchTerms(item.name,item.aliases)) }))
      .sort((a,b) => b.score - a.score);
    expect(ranked[0].item.name).toBe(product);
  }
});
