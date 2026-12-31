var auth_hdr = require('../lib/auth_header')


describe('Parsing Auth Header field-value', function() {

    it('Should handle single space separated values', function() {
        var res = auth_hdr.parse("SCHEME VALUE");
        expect(res).to.deep.equal({scheme: "SCHEME", value: "VALUE"});
    });


    it('Should handle CRLF separator', function() {
        var res = auth_hdr.parse("SCHEME\nVALUE");
        expect(res).to.deep.equal({scheme: "SCHEME", value: "VALUE"});
    });


    it('Should handle malformed authentication headers with no scheme', function() {
        var res = auth_hdr.parse("malformed");
        expect(res).to.not.be.ok;
    });


    it('Should return null when the auth header is not a string', function() {
        var res = auth_hdr.parse({});
        expect(res).to.be.null;
    });


    it('Should handle repeated, tab and surrounding whitespace', function() {
        ["SCHEME  VALUE", "SCHEME\tVALUE", " SCHEME VALUE", "SCHEME VALUE "].forEach(function(header) {
            expect(auth_hdr.parse(header)).to.deep.equal({scheme: "SCHEME", value: "VALUE"});
        });
    });


    it('Should ignore anything after the value', function() {
        var res = auth_hdr.parse("SCHEME VALUE extra");
        expect(res).to.deep.equal({scheme: "SCHEME", value: "VALUE"});
    });


    // An unanchored expression takes seconds, a linear one well under a millisecond.
    it('Should parse a long value without whitespace in linear time', function() {
        var header = new Array(64001).join('a');
        var start = Date.now();
        expect(auth_hdr.parse(header)).to.be.null;
        expect(Date.now() - start).to.be.below(500);
    });
});
