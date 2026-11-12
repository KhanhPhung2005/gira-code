"""Regenerate Sprint 2 schema snapshots and default config for review."""
import json
from backend.function_pages import FunctionPageResponse, ResultManifest
from pathlib import Path
from backend.sprint2_contracts import ExtractionConfig, ExtractionResult, Sprint2Request, Sprint2Report, Sprint2File


def main():
    root = Path(__file__).parent
    schemas = root / 'schemas'
    versions = {
        ExtractionConfig: 'v2',
        ExtractionResult: 'v3',
        Sprint2Request: 'v2',
        Sprint2Report: 'v3',
        Sprint2File: 'v3',
    }
    for model, version in versions.items():
        (schemas / f'{model.__name__}-{version}.schema.json').write_text(
            json.dumps(model.model_json_schema(), ensure_ascii=False, indent=2) + '\n', encoding='utf-8')
    for model, name in ((FunctionPageResponse, 'FunctionPageResponse-v1'), (ResultManifest, 'ResultManifest-v4')):
        (schemas / f'{name}.schema.json').write_text(
            json.dumps(model.model_json_schema(), ensure_ascii=False, indent=2) + '\n', encoding='utf-8')
    (root / 'sprint2_config.json').write_text(ExtractionConfig().model_dump_json(indent=2) + '\n', encoding='utf-8')


if __name__ == '__main__':
    main()
