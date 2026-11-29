import type {
	IAuthenticateGeneric,
	Icon,
	ICredentialTestRequest,
	ICredentialType,
	INodeProperties,
} from 'n8n-workflow';

export class SlateboxApi implements ICredentialType {
	name = 'slateboxApi';

	displayName = 'Slatebox API';

	icon: Icon = { light: 'file:slatebox.svg', dark: 'file:slatebox.dark.svg' };

	documentationUrl =
		'https://github.com/Slatebox/slatebox/tree/main/packages/n8n-nodes-slatebox#credentials';

	properties: INodeProperties[] = [
		{
			displayName: 'API Token',
			name: 'apiToken',
			type: 'string',
			typeOptions: { password: true },
			default: '',
			required: true,
			description:
				'A personal API token. In Slatebox, open your profile, then Developer access, and create a token.',
		},
		{
			displayName: 'Server Address',
			name: 'baseUrl',
			type: 'string',
			default: 'https://app.slatebox.com',
			required: true,
			description:
				'Where your Slatebox runs. Keep the default for Slatebox Cloud, or enter the address of your own Slatebox.',
		},
	];

	authenticate: IAuthenticateGeneric = {
		type: 'generic',
		properties: {
			headers: {
				Authorization: '=Bearer {{$credentials.apiToken}}',
			},
		},
	};

	test: ICredentialTestRequest = {
		request: {
			baseURL: '={{$credentials.baseUrl.replace(/\\/+$/, "")}}/api/v1',
			url: '/me',
			method: 'GET',
		},
	};
}
