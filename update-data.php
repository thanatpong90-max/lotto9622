<?php
declare(strict_types=1);

function fetchUrl(
    string $url,
    string $method = 'GET',
    ?string $payload = null,
    ?string $referer = null
): string|false
{
    $headers = "User-Agent: Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36\r\n";
    $headers .= "Accept: text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8\r\n";
    $headers .= "Accept-Language: th-TH,th;q=0.9,en-US;q=0.8,en;q=0.7\r\n";
    if ($payload !== null) {
        $headers .= "Content-Type: application/json\r\n";
    }
    if ($referer !== null) {
        $headers .= "Referer: {$referer}\r\n";
    }

    $context = stream_context_create([
        'http' => [
            'method' => $method,
            'header' => $headers,
            'content' => $payload ?? '',
            'ignore_errors' => true,
            'timeout' => 30,
        ],
        'ssl' => [
            'verify_peer' => false,
            'verify_peer_name' => false,
        ],
    ]);

    return @file_get_contents($url, false, $context);
}

function writeJson(string $path, array $data): void
{
    $json = json_encode(
        $data,
        JSON_PRETTY_PRINT | JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES
    );

    if ($json === false) {
        throw new RuntimeException("JSON encode failed for {$path}");
    }

    if (file_put_contents($path, $json . PHP_EOL) === false) {
        throw new RuntimeException("Cannot write {$path}");
    }
}

function updateLao(): void
{
    $query = <<<'GRAPHQL'
query laoLottoes($first: Int, $after: String) {
  laoLottoes(first: $first, after: $after) {
    edges {
      node {
        dateSlug
        prizeResult {
          last4Prize
        }
      }
    }
  }
}
GRAPHQL;

    $payload = json_encode([
        'operationName' => 'laoLottoes',
        'query' => $query,
        'variables' => ['first' => 100, 'after' => null],
    ], JSON_UNESCAPED_UNICODE);

    $response = fetchUrl('https://graph.sanook.com/', 'POST', $payload);
    $data = $response === false ? null : json_decode($response, true);
    $edges = $data['data']['laoLottoes']['edges'] ?? null;

    if (!is_array($edges)) {
        throw new RuntimeException('Sanook GraphQL response is invalid');
    }

    $records = [];
    foreach ($edges as $edge) {
        $slug = (string) ($edge['node']['dateSlug'] ?? '');
        $number = (string) ($edge['node']['prizeResult']['last4Prize'] ?? '');

        if (
            !preg_match('/^(?<day>\d{2})(?<month>\d{2})(?<year>\d{4})$/', $slug, $match)
            || !preg_match('/^\d{4}$/', $number)
        ) {
            continue;
        }

        $records[] = [
            'date' => sprintf(
                '%04d-%02d-%02d',
                (int) $match['year'] - 543,
                (int) $match['month'],
                (int) $match['day']
            ),
            'number' => $number,
        ];
    }

    if (!$records) {
        throw new RuntimeException('No Lao lottery records found');
    }

    writeJson('sanook-data.json', [
        'source' => 'https://graph.sanook.com/',
        'fetchedAt' => gmdate('c'),
        'count' => count($records),
        'records' => $records,
    ]);
}

function updateHanoi(): void
{
    $records = [];
    $lastResponse = '';

    for ($page = 1; $page <= 4; $page += 1) {
        $html = fetchUrl(
            'https://exphuay.com/backward/minhngoc?page=' . $page,
            'GET',
            null,
            'https://exphuay.com/backward/minhngoc'
        );

        if ($html === false) {
            throw new RuntimeException("Cannot fetch Hanoi page {$page}");
        }
        $lastResponse = $html;

        preg_match_all(
            '/href="\/result\/minhngoc\?date=(\d{4}-\d{2}-\d{2})".{0,3500}?>(\d{3})<\/span>.*?>?(\d{2})<\/span>/s',
            $html,
            $matches,
            PREG_SET_ORDER
        );

        foreach ($matches as $match) {
            $records[] = [
                'date' => $match[1],
                'top' => $match[2],
                'bottom' => $match[3],
            ];
        }
    }

    if (!$records) {
        preg_match('/<title[^>]*>(.*?)<\/title>/is', $lastResponse, $titleMatch);
        $responseTitle = isset($titleMatch[1])
            ? trim(html_entity_decode(strip_tags($titleMatch[1]), ENT_QUOTES | ENT_HTML5, 'UTF-8'))
            : 'missing page title';
        throw new RuntimeException(
            "No Hanoi lottery records found; source response title: {$responseTitle}"
        );
    }

    writeJson('hanoi-data.json', [
        'source' => 'https://exphuay.com/backward/minhngoc',
        'fetchedAt' => gmdate('c'),
        'count' => count($records),
        'records' => $records,
    ]);
}

try {
    updateLao();
    updateHanoi();
} catch (Throwable $error) {
    fwrite(STDERR, $error->getMessage() . PHP_EOL);
    exit(1);
}
