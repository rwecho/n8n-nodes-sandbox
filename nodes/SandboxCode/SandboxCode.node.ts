import type {
	IExecuteFunctions,
	INodeExecutionData,
	INodeType,
	INodeTypeDescription,
} from 'n8n-workflow';
import { NodeConnectionType, NodeOperationError } from 'n8n-workflow';

/**
 * SandboxCode
 * A remote code execution node that sends user code to an external sandbox API.
 *
 * API Endpoint: POST https://sandbox.0x2a.top/v1/sandbox/run
 * Required Header: X-Api-Key: dify-n8n
 * JSON Body: { language: 'python3', code: string, enable_network: boolean }
 * Response Shape:
 * {
 *   code: number,
 *   message: string,
 *   data: { error: string, stdout: string }
 * }
 */
export class SandboxCode implements INodeType {
	description: INodeTypeDescription = {
		displayName: 'Sandbox Code',
		name: 'sandboxCode',
		icon: { light: 'file:sandboxcode.svg', dark: 'file:sandboxcode.svg' },
		subtitle: '={{$parameter["language"]}}',
		group: ['transform'],
		version: 1,
		description: 'Execute code remotely via sandbox API',
		defaults: {
			name: 'Sandbox Code',
		},
		inputs: [NodeConnectionType.Main],
		outputs: [NodeConnectionType.Main],
		usableAsTool: true,
		credentials: [
			{
				name: 'sandboxApi',
				required: true,
			},
		],
		properties: [
			{
				displayName: 'Language',
				name: 'language',
				type: 'options',
				default: 'python3',
				description: 'Programming language to execute remotely',
				options: [
					{
						name: 'Python 3',
						value: 'python3',
					},
					{
						name: 'JavaScript (Node.js)',
						value: 'javascript',
					},
				],
			},
			{
				displayName: 'Enable Network',
				name: 'enableNetwork',
				type: 'boolean',
				default: true,
				description: 'Whether to allow outbound network access inside the sandbox',
			},
			{
				displayName: 'Code',
				name: 'code',
				type: 'string',
				typeOptions: {
					rows: 10,
				},
				default: 'print("hello")',
				description: 'Source code to execute remotely',
				noDataExpression: false,
			},
		],
	};

	async execute(this: IExecuteFunctions): Promise<INodeExecutionData[][]> {
		const items = this.getInputData();
		const returnItems: INodeExecutionData[] = [];

		for (let i = 0; i < items.length; i++) {
			try {
				const language = this.getNodeParameter('language', i) as string;
				const enableNetwork = this.getNodeParameter('enableNetwork', i) as boolean;
				const code = this.getNodeParameter('code', i) as string;

				// Retrieve credential data
				const credentials = await this.getCredentials('sandboxApi');
				const baseUrl = (credentials.baseUrl as string).replace(/\/$/, '');
				const apiKey = credentials.apiKey as string;

				let finalCode = code;
				if (language === 'python3') {
					// Split imports and body so imports stay at top-level
					const lines = code.replace(/\r\n/g, '\n').split('\n');
					const importLines: string[] = [];
					const bodyLines: string[] = [];
					for (const ln of lines) {
						if (/^\s*(import |from [\w.]+ import )/.test(ln)) importLines.push(ln);
						else bodyLines.push(ln);
					}
					// Remove trailing empty lines in body
					while (bodyLines.length && bodyLines[bodyLines.length - 1].trim() === '') bodyLines.pop();
					const indented = bodyLines.length
						? bodyLines.map((l) => (l.trim() ? '    ' + l : '    ')).join('\n')
						: '    pass';
					const uniqueImports = Array.from(new Set(importLines));
					finalCode = [
						'# Auto-wrapped by n8n Sandbox Code node to allow top-level await',
						...uniqueImports,
						'import asyncio',
						'async def __n8n_main__():',
						indented,
						"if __name__ == '__main__':",
						'    asyncio.run(__n8n_main__())',
					].join('\n');
				} else if (language === 'javascript') {
					// Wrap JavaScript in async IIFE for top-level await support
					const raw = code.replace(/\r\n/g, '\n');
					const lines = raw.split('\n');
					let strictLine = '';
					if (lines.length && /^\s*['\"]use strict['\"];?\s*$/.test(lines[0])) {
						strictLine = lines.shift() as string;
					}
					const bodyIndented = lines.map((l) => (l.length ? '  ' + l : '')).join('\n');
					finalCode = [
						'// Auto-wrapped by n8n Sandbox Code node to allow top-level await',
						strictLine,
						'(async () => {',
						bodyIndented,
						'})().catch(e => { console.error(e); throw e; });',
					]
						.filter(Boolean)
						.join('\n');
				}

				const body = {
					language,
					code: finalCode,
					enable_network: enableNetwork,
				};

				const response = await this.helpers.httpRequest({
					method: 'POST',
					url: `${baseUrl}/v1/sandbox/run`,
					headers: {
						'Content-Type': 'application/json',
						'X-Api-Key': apiKey,
					},
					body,
					json: true,
				});

				// Expected response validation
				if (typeof response !== 'object' || response === null) {
					throw new NodeOperationError(this.getNode(), 'Invalid API response (not an object)', {
						itemIndex: i,
					});
				}

				const {
					code: statusCode,
					message,
					data,
				} = response as {
					code?: number;
					message?: string;
					data?: { error?: string; stdout?: string };
				};

				if (statusCode !== 0) {
					throw new NodeOperationError(
						this.getNode(),
						`Sandbox execution failed: ${message || 'Unknown error'}`,
						{ itemIndex: i },
					);
				}

				const stdout = data?.stdout ?? '';
				const error = data?.error ?? '';

				returnItems.push({
					json: {
						success: true,
						language,
						stdout,
						error,
					},
				});
			} catch (error) {
				if (this.continueOnFail()) {
					returnItems.push({
						json: { success: false, error: (error as Error).message },
						pairedItem: i,
					});
					continue;
				}
				throw new NodeOperationError(this.getNode(), error as Error, { itemIndex: i });
			}
		}

		return [returnItems];
	}
}
