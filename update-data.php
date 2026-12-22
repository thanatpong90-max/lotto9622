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
            $source = 'https://www.minhngoc.net.vn/ket-qua-xo-so/mien-bac.html';
            $html = fetchUrl($source, 'GET', null, $source);

            if ($html === false) {
                        throw new RuntimeException('Cannot fetch Hanoi results from MinhNgoc');
            }

            $document = new DOMDocument();
            $previousLibxmlSetting = libxml_use_internal_errors(true);
            try {
                        $loaded = $document->loadHTML($html);
            } finally {
                        libxml_clear_errors();
                        libxml_use_internal_errors($previousLibxmlSetting);
            }

            if (!$loaded) {
                        throw new RuntimeException('Cannot parse Hanoi results from MinhNgoc');
            }

            $xpath = new DOMXPath($document);
            $tables = $xpath->query(
                        '//table[contains(concat(" ", normalize-space(@class), " "), " bkqtinhmienbac ")]'
                    );

            if ($tables === false) {
                        throw new RuntimeException('Cannot locate Hanoi result tables on MinhNgoc');
            }

            $recordsByDate = [];
            foreach ($tables as $table) {
                        $dateNodes = $xpath->query(
                                        './/td[contains(concat(" ", normalize-space(@class), " "), " ngay ")]//a',
                                        $table
                                    );
                        $specialNodes = $xpath->query(
                                        './/td[contains(concat(" ", normalize-space(@class), " "), " giaidb ")]//div',
                                        $table
                                    );
                        $firstPrizeNodes = $xpath->query(
                                        './/td[contains(concat(" ", normalize-space(@class), " "), " giai1 ")]//div',
                                        $table
                                    );

                        if (
                                        $dateNodes === false
                                        || $specialNodes === false
                                        || $firstPrizeNodes === false
                                        || $dateNodes->length === 0
                                        || $specialNodes->length === 0
                                        || $firstPrizeNodes->length === 0
                                    ) {
                                        continue;
                        }

                        $dateValue = trim($dateNodes->item(0)->textContent);
                        $date = DateTimeImmutable::createFromFormat('!d/m/Y', $dateValue);
                        $special = preg_replace('/\D+/', '', $specialNodes->item(0)->textContent);
                        $firstPrize = preg_replace('/\D+/', '', $firstPrizeNodes->item(0)->textContent);

                        if (
                                        $date === false
                                        || $date->format('d/m/Y') !== $dateValue
                                        || !is_string($special)
                                        || !preg_match('/^\d{5}$/', $special)
                                        || !is_string($firstPrize)
                                        || !preg_match('/^\d{5}$/', $firstPrize)
                                    ) {
                                        continue;
                        }

                        $isoDate = $date->format('Y-m-d');
                        $recordsByDate[$isoDate] = [
                                        'date' => $isoDate,
                                        'top' => substr($special, -3),
                                        'bottom' => substr($firstPrize, -2),
                                    ];
            }

            if (!$recordsByDate) {
                        throw new RuntimeException('No complete Hanoi lottery records found on MinhNgoc');
            }

            $existingJson = file_get_contents('hanoi-data.json');
            if ($existingJson === false) {
                        throw new RuntimeException('Cannot read existing Hanoi data for history preservation');
            }

            $existingData = json_decode($existingJson, true, 512, JSON_THROW_ON_ERROR);
            if (!is_array($existingData['records'] ?? null)) {
                        throw new RuntimeException('Existing Hanoi data has an invalid records list');
            }

            foreach ($existingData['records'] as $record) {
                        if (
                                        !is_array($record)
                                        || !isset($record['date'], $record['top'], $record['bottom'])
                                        || !preg_match('/^\d{4}-\d{2}-\d{2}$/', (string) $record['date'])
                                        || !preg_match('/^\d{3}$/', (string) $record['top'])
                                        || !preg_match('/^\d{2}$/', (string) $record['bottom'])
                                    ) {
                                        throw new RuntimeException('Existing Hanoi data contains an invalid record');
                        }

                        if (!isset($recordsByDate[$record['date']])) {
                                        $recordsByDate[$record['date']] = [
                                                            'date' => $record['date'],
                                                            'top' => $record['top'],
                                                            'bottom' => $record['bottom'],
                                                        ];
                        }
            }

            $records = array_values($recordsByDate);
            usort(
                        $records,
                        static fn (array $left, array $right): int => strcmp($right['date'], $left['date'])
                    );
            $records = array_slice($records, 0, 120);

            writeJson('hanoi-data.json', [
                              'source' => $source,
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
