# 배포

```bash
python -m etl.export_analysis
git add frontend && git commit
bash frontend/scripts/build-pages.sh /path/to/empty-dir docs/recorded_summary.json
```

결과를 `gh-pages` 루트에 올리면 GitHub Pages가 게시합니다. 직접 여는 주소는 `/#/pitch-lab`, `/#/scouting`, `/#/quality`입니다. 자세한 공개 범위와 기존 기록은 [GitHub Pages 배포](pages_deployment.md)와 [출처 감사](source_audit.md)에 있습니다.
