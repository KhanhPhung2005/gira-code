"""Offline Sprint 2 extraction and training-feature export."""
import argparse
import json
from pathlib import Path

from backend.extraction import extract, dataset_rows, ExtractionError
from backend.sprint2_contracts import ExtractionConfig
from backend.storage import outside_repository


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--repository', type=Path, required=True)
    parser.add_argument('--revision', default='HEAD')
    parser.add_argument('--config', type=Path)
    parser.add_argument('--output', type=Path)
    parser.add_argument('--dataset-output', type=Path)
    args = parser.parse_args()
    config = ExtractionConfig.model_validate_json(args.config.read_text(encoding='utf-8')) if args.config else ExtractionConfig()
    try:
        # Validate destinations before doing work; never change the analyzed repository.
        destinations = [outside_repository(p, args.repository) if p else None for p in (args.output, args.dataset_output)]
        result = extract(args.repository, args.revision, config)
        report = result.model_dump(mode='json')
        for path, value in zip(destinations, (report, dataset_rows(result))):
            if path:
                path.parent.mkdir(parents=True, exist_ok=True)
                path.write_text(json.dumps(value, indent=2, ensure_ascii=False) + '\n', encoding='utf-8')
        if args.output is None:
            print(json.dumps(report, indent=2, ensure_ascii=True))
    except ExtractionError as exc:
        parser.exit(2, f'{exc.code}: {exc}\n')
    except ValueError as exc:
        parser.exit(2, f'INVALID_CONFIGURATION: {exc}\n')


if __name__ == '__main__':
    main()
