export const ABRASF_202_BOM_XML = `\uFEFF<?xml version="1.0" encoding="UTF-8"?>
<CompNfse xmlns="http://www.abrasf.org.br/nfse.xsd">
  <Nfse versao="2.02">
    <InfNfse>
      <Numero>202600000000008</Numero>
      <PrestadorServico>
        <IdentificacaoPrestador>
          <CpfCnpj>
            <Cnpj>11222333000181</Cnpj>
          </CpfCnpj>
        </IdentificacaoPrestador>
        <Endereco>
          <Numero>500</Numero>
        </Endereco>
      </PrestadorServico>
      <ValoresNfse>
        <ValorLiquidoNfse>800.00</ValorLiquidoNfse>
      </ValoresNfse>
      <DeclaracaoPrestacaoServico>
        <InfDeclaracaoPrestacaoServico>
          <Servico>
            <Valores>
              <ValorServicos>950.50</ValorServicos>
            </Valores>
            <Discriminacao>CONSULTA MEDICA; DEP: ANA PAULA (CPF 111.444.777-35) 950,50</Discriminacao>
          </Servico>
          <Tomador>
            <IdentificacaoTomador>
              <CpfCnpj>
                <Cpf>529.982.247-25</Cpf>
              </CpfCnpj>
            </IdentificacaoTomador>
            <RazaoSocial>MARIA CLARA TESTE</RazaoSocial>
            <Endereco>
              <Numero>999</Numero>
            </Endereco>
          </Tomador>
        </InfDeclaracaoPrestacaoServico>
      </DeclaracaoPrestacaoServico>
    </InfNfse>
  </Nfse>
</CompNfse>`;

export const ABRASF_10_PREFIXED_XML = `<?xml version="1.0" encoding="UTF-8"?>
<ns2:CompNfse xmlns:ns2="http://www.abrasf.org.br/ABRASF/arquivos/nfse.xsd">
  <ns2:Nfse>
    <ns2:InfNfse>
      <ns2:Numero>00001045</ns2:Numero>
      <ns2:ValoresNfse>
        <ns2:ValorLiquidoNfse>420.00</ns2:ValorLiquidoNfse>
      </ns2:ValoresNfse>
      <ns2:Servico>
        <ns2:Discriminacao>ATENDIMENTO CLINICO</ns2:Discriminacao>
      </ns2:Servico>
      <ns2:PrestadorServico>
        <ns2:IdentificacaoPrestador>
          <ns2:Cnpj>12345678000195</ns2:Cnpj>
        </ns2:IdentificacaoPrestador>
      </ns2:PrestadorServico>
      <ns2:TomadorServico>
        <ns2:IdentificacaoTomador>
          <ns2:CpfCnpj>
            <ns2:Cpf>11144477735</ns2:Cpf>
          </ns2:CpfCnpj>
        </ns2:IdentificacaoTomador>
        <ns2:NomeRazaoSocial>JOAO PEDRO TESTE</ns2:NomeRazaoSocial>
      </ns2:TomadorServico>
    </ns2:InfNfse>
  </ns2:Nfse>
</ns2:CompNfse>`;

export const NACIONAL_VALID_XML = `<?xml version="1.0" encoding="UTF-8"?>
<NFSe xmlns="http://www.sped.fazenda.gov.br/nfse" versao="1.00">
  <infNFSe Id="NFS2928703221122233300018100000000000004226011234567890">
    <nNFSe>42</nNFSe>
    <cStat>100</cStat>
    <emit>
      <CNPJ>11222333000181</CNPJ>
      <xNome>CLINICA MODELO LTDA</xNome>
    </emit>
    <DPS versao="1.00">
      <infDPS>
        <toma>
          <CPF>12345678909</CPF>
          <xNome>CARLOS EDUARDO TESTE</xNome>
        </toma>
        <serv>
          <cServ>
            <xDescServ>SESSAO DE TERAPIA</xDescServ>
          </cServ>
        </serv>
        <valores>
          <vServPrest>
            <vServ>380.25</vServ>
          </vServPrest>
        </valores>
      </infDPS>
    </DPS>
  </infNFSe>
</NFSe>`;

export const NACIONAL_CANCEL_EVENT_XML = `<?xml version="1.0" encoding="UTF-8"?>
<pedRegEvento xmlns="http://www.sped.fazenda.gov.br/nfse" versao="1.00">
  <infPedReg>
    <chNFSe>2928703221122233300018100000000000004226011234567890</chNFSe>
    <e101101>
      <xDesc>Cancelamento de NFS-e</xDesc>
    </e101101>
  </infPedReg>
</pedRegEvento>`;

export const NACIONAL_CANCEL_EVENT_TPEVENTO_XML = `<?xml version="1.0" encoding="UTF-8"?>
<evento xmlns="http://www.sped.fazenda.gov.br/nfse" versao="1.00">
  <infEvento>
    <chNFSe>2928703221122233300018100000000000004226011234567890</chNFSe>
    <tpEvento>101101</tpEvento>
  </infEvento>
</evento>`;

export const MULTI_NOTE_LISTA_XML = `<?xml version="1.0" encoding="UTF-8"?>
<ListaNfse xmlns="http://www.abrasf.org.br/nfse.xsd">
  <CompNfse>
    <Nfse>
      <InfNfse>
        <Numero>202600000000101</Numero>
        <PrestadorServico>
          <IdentificacaoPrestador>
            <CpfCnpj><Cnpj>11222333000181</Cnpj></CpfCnpj>
          </IdentificacaoPrestador>
        </PrestadorServico>
        <DeclaracaoPrestacaoServico>
          <InfDeclaracaoPrestacaoServico>
            <Servico>
              <Valores><ValorServicos>200.00</ValorServicos></Valores>
              <Discriminacao>ATENDIMENTO 1</Discriminacao>
            </Servico>
            <Tomador>
              <IdentificacaoTomador><CpfCnpj><Cpf>52998224725</Cpf></CpfCnpj></IdentificacaoTomador>
              <RazaoSocial>PACIENTE UM</RazaoSocial>
            </Tomador>
          </InfDeclaracaoPrestacaoServico>
        </DeclaracaoPrestacaoServico>
      </InfNfse>
    </Nfse>
  </CompNfse>
  <CompNfse>
    <Nfse>
      <InfNfse>
        <Numero>202600000000102</Numero>
        <PrestadorServico>
          <IdentificacaoPrestador>
            <CpfCnpj><Cnpj>11222333000181</Cnpj></CpfCnpj>
          </IdentificacaoPrestador>
        </PrestadorServico>
        <DeclaracaoPrestacaoServico>
          <InfDeclaracaoPrestacaoServico>
            <Servico>
              <Valores><ValorServicos>350.00</ValorServicos></Valores>
              <Discriminacao>ATENDIMENTO 2</Discriminacao>
            </Servico>
            <Tomador>
              <IdentificacaoTomador><CpfCnpj><Cpf>11144477735</Cpf></CpfCnpj></IdentificacaoTomador>
              <RazaoSocial>PACIENTE DOIS</RazaoSocial>
            </Tomador>
          </InfDeclaracaoPrestacaoServico>
        </DeclaracaoPrestacaoServico>
      </InfNfse>
    </Nfse>
  </CompNfse>
</ListaNfse>`;

export const TOMADOR_CNPJ_XML = `<?xml version="1.0" encoding="UTF-8"?>
<CompNfse xmlns="http://www.abrasf.org.br/nfse.xsd">
  <Nfse>
    <InfNfse>
      <Numero>202600000000201</Numero>
      <PrestadorServico>
        <IdentificacaoPrestador>
          <CpfCnpj><Cnpj>11222333000181</Cnpj></CpfCnpj>
        </IdentificacaoPrestador>
      </PrestadorServico>
      <DeclaracaoPrestacaoServico>
        <InfDeclaracaoPrestacaoServico>
          <Servico>
            <Valores><ValorServicos>1500.00</ValorServicos></Valores>
            <Discriminacao>EXAMES CONVENIO</Discriminacao>
          </Servico>
          <Tomador>
            <IdentificacaoTomador>
              <CpfCnpj><Cnpj>12345678000195</Cnpj></CpfCnpj>
            </IdentificacaoTomador>
            <RazaoSocial>EMPRESA CONVENIADA SA</RazaoSocial>
          </Tomador>
        </InfDeclaracaoPrestacaoServico>
      </DeclaracaoPrestacaoServico>
    </InfNfse>
  </Nfse>
</CompNfse>`;

export const MISSING_TOMADOR_CPF_XML = `<?xml version="1.0" encoding="UTF-8"?>
<CompNfse xmlns="http://www.abrasf.org.br/nfse.xsd">
  <Nfse>
    <InfNfse>
      <Numero>202600000000202</Numero>
      <DeclaracaoPrestacaoServico>
        <InfDeclaracaoPrestacaoServico>
          <Servico>
            <Valores><ValorServicos>100.00</ValorServicos></Valores>
            <Discriminacao>CONSULTA SEM TOMADOR</Discriminacao>
          </Servico>
          <Tomador>
            <RazaoSocial>PACIENTE SEM DOC</RazaoSocial>
          </Tomador>
        </InfDeclaracaoPrestacaoServico>
      </DeclaracaoPrestacaoServico>
    </InfNfse>
  </Nfse>
</CompNfse>`;

export const CANCELED_BY_TAG_XML = `<?xml version="1.0" encoding="UTF-8"?>
<CompNfse xmlns="http://www.abrasf.org.br/nfse.xsd">
  <Nfse>
    <InfNfse>
      <Numero>202600000000203</Numero>
      <DeclaracaoPrestacaoServico>
        <InfDeclaracaoPrestacaoServico>
          <Servico>
            <Valores><ValorServicos>400.00</ValorServicos></Valores>
            <Discriminacao>CONSULTA CANCELADA</Discriminacao>
          </Servico>
          <Tomador>
            <IdentificacaoTomador><CpfCnpj><Cpf>52998224725</Cpf></CpfCnpj></IdentificacaoTomador>
            <RazaoSocial>PACIENTE CANCELADO</RazaoSocial>
          </Tomador>
        </InfDeclaracaoPrestacaoServico>
      </DeclaracaoPrestacaoServico>
    </InfNfse>
  </Nfse>
  <NfseCancelamento>
    <Confirmacao>
      <DataHora>2026-03-10T10:00:00</DataHora>
    </Confirmacao>
  </NfseCancelamento>
</CompNfse>`;

export const CANCELED_BY_SITUACAO_2_AND_CNPJ_XML = `<?xml version="1.0" encoding="UTF-8"?>
<CompNfse xmlns="http://www.abrasf.org.br/nfse.xsd">
  <Nfse>
    <InfNfse>
      <Numero>202600000000204</Numero>
      <Situacao>2</Situacao>
      <DeclaracaoPrestacaoServico>
        <InfDeclaracaoPrestacaoServico>
          <Servico>
            <Valores><ValorServicos>400.00</ValorServicos></Valores>
            <Discriminacao>CANCELADA E CNPJ</Discriminacao>
          </Servico>
          <Tomador>
            <IdentificacaoTomador><CpfCnpj><Cnpj>12345678000195</Cnpj></CpfCnpj></IdentificacaoTomador>
            <RazaoSocial>EMPRESA TESTE</RazaoSocial>
          </Tomador>
        </InfDeclaracaoPrestacaoServico>
      </DeclaracaoPrestacaoServico>
    </InfNfse>
  </Nfse>
</CompNfse>`;

export const CANCELED_BY_STATUS_TEXT_XML = `<?xml version="1.0" encoding="UTF-8"?>
<Nfse xmlns="http://www.abrasf.org.br/nfse.xsd">
  <InfNfse>
    <Numero>202600000000205</Numero>
    <StatusNfse>Cancelada</StatusNfse>
    <Servico>
      <Valores><ValorServicos>300.00</ValorServicos></Valores>
      <Discriminacao>STATUS CANCELADA</Discriminacao>
    </Servico>
    <TomadorServico>
      <IdentificacaoTomador><CpfCnpj><Cpf>52998224725</Cpf></CpfCnpj></IdentificacaoTomador>
      <RazaoSocial>PACIENTE STATUS</RazaoSocial>
    </TomadorServico>
  </InfNfse>
</Nfse>`;

export const SUBSTITUTED_BASE_310_XML = `<?xml version="1.0" encoding="UTF-8"?>
<CompNfse xmlns="http://www.abrasf.org.br/nfse.xsd">
  <Nfse>
    <InfNfse>
      <Numero>202600000000310</Numero>
      <PrestadorServico>
        <IdentificacaoPrestador><CpfCnpj><Cnpj>11222333000181</Cnpj></CpfCnpj></IdentificacaoPrestador>
      </PrestadorServico>
      <DeclaracaoPrestacaoServico>
        <InfDeclaracaoPrestacaoServico>
          <Servico>
            <Valores><ValorServicos>500.00</ValorServicos></Valores>
            <Discriminacao>NOTA ANTIGA</Discriminacao>
          </Servico>
          <Tomador>
            <IdentificacaoTomador><CpfCnpj><Cpf>52998224725</Cpf></CpfCnpj></IdentificacaoTomador>
            <RazaoSocial>PACIENTE SUBSTITUIDO</RazaoSocial>
          </Tomador>
        </InfDeclaracaoPrestacaoServico>
      </DeclaracaoPrestacaoServico>
    </InfNfse>
  </Nfse>
</CompNfse>`;

export const SUBSTITUTING_313_XML = `<?xml version="1.0" encoding="UTF-8"?>
<CompNfse xmlns="http://www.abrasf.org.br/nfse.xsd">
  <Nfse>
    <InfNfse>
      <Numero>202600000000313</Numero>
      <NfseSubstituida>202600000000310</NfseSubstituida>
      <PrestadorServico>
        <IdentificacaoPrestador><CpfCnpj><Cnpj>11222333000181</Cnpj></CpfCnpj></IdentificacaoPrestador>
      </PrestadorServico>
      <DeclaracaoPrestacaoServico>
        <InfDeclaracaoPrestacaoServico>
          <Servico>
            <Valores><ValorServicos>550.00</ValorServicos></Valores>
            <Discriminacao>NOTA RETIFICADA</Discriminacao>
          </Servico>
          <Tomador>
            <IdentificacaoTomador><CpfCnpj><Cpf>52998224725</Cpf></CpfCnpj></IdentificacaoTomador>
            <RazaoSocial>PACIENTE SUBSTITUIDO</RazaoSocial>
          </Tomador>
        </InfDeclaracaoPrestacaoServico>
      </DeclaracaoPrestacaoServico>
    </InfNfse>
  </Nfse>
</CompNfse>`;

export const INLINE_SUBSTITUIDA_XML = `<?xml version="1.0" encoding="UTF-8"?>
<CompNfse xmlns="http://www.abrasf.org.br/nfse.xsd">
  <Nfse>
    <InfNfse>
      <Numero>202600000000311</Numero>
      <SubstituicaoNfse>
        <NfseSubstituidora>313</NfseSubstituidora>
      </SubstituicaoNfse>
      <DeclaracaoPrestacaoServico>
        <InfDeclaracaoPrestacaoServico>
          <Servico>
            <Valores><ValorServicos>600.00</ValorServicos></Valores>
            <Discriminacao>SUBSTITUIDA INLINE</Discriminacao>
          </Servico>
          <Tomador>
            <IdentificacaoTomador><CpfCnpj><Cpf>11144477735</Cpf></CpfCnpj></IdentificacaoTomador>
            <RazaoSocial>PACIENTE INLINE</RazaoSocial>
          </Tomador>
        </InfDeclaracaoPrestacaoServico>
      </DeclaracaoPrestacaoServico>
    </InfNfse>
  </Nfse>
</CompNfse>`;

export const MALFORMED_XML = `<CompNfse><Nfse><InfNfse><Numero>123</CompNfse>`;
export const NON_NFSE_XML = `<?xml version="1.0" encoding="UTF-8"?><root><foo>bar</foo></root>`;
