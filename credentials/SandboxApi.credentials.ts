import type {
	IAuthenticateGeneric,
	ICredentialTestRequest,
	ICredentialType,
	INodeProperties,
} from 'n8n-workflow';

export class SandboxApi implements ICredentialType {
	name = 'sandboxApi';
	displayName = 'Sandbox API';
	documentationUrl = 'https://sandbox.0x2a.top';

	properties: INodeProperties[] = [
		{
			displayName: 'Base URL',
			name: 'baseUrl',
			type: 'string',
			default: 'https://sandbox.0x2a.top',
			description: 'Base URL of the sandbox execution service',
		},
		{
			displayName: 'API Key',
			name: 'apiKey',
			type: 'string',
			default: '',
			description: 'API key to authenticate requests (sent as X-Api-Key header)',
			typeOptions: { password: true },
		},
	];

	// Generic header injection (optional because the node sets header manually, but keeps credential reusable)
	authenticate: IAuthenticateGeneric = {
		type: 'generic',
		properties: {
			headers: {
				'X-Api-Key': '={{$credentials.apiKey}}',
			},
		},
	};

	// Basic test: attempt a run with trivial code; success if HTTP 200 and code===0
	test: ICredentialTestRequest = {
		request: {
			method: 'POST',
			baseURL: '={{$credentials.baseUrl}}',
			url: '/v1/sandbox/run',
			headers: {
				'Content-Type': 'application/json',
				'X-Api-Key': '={{$credentials.apiKey}}',
			},
			body: {
				language: 'python3',
				code: "print('ping')",
				enable_network: false,
			},
			json: true,
		},
	};
}
